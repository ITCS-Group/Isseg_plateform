import {
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuditAction, Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, createHmac, randomUUID } from 'crypto';
import { PrismaService } from '../database/prisma/prisma.service';
import { BCRYPT_ROUNDS, comparerMotDePasse, empreinteARenforcer } from './mot-de-passe';
import { AppareilsConnusService } from '../limitation/appareils-connus.service';
import type { LoginDto } from './dto/login.dto';
import type { RefreshTokenDto } from './dto/refresh-token.dto';
import type {
  AuthenticatedUser,
  AuthTokens,
  JwtPayload,
  RefreshPayload,
} from './interfaces/auth.interfaces';
import { REPRISE_DEFAUT_S } from './renouvellement.config';

/** Type Prisma pour un utilisateur avec ses rôles et permissions imbriqués */
type UtilisateurAvecRoles = Prisma.UtilisateurGetPayload<{
  include: {
    roles: {
      include: {
        role: {
          include: {
            permissions: { include: { permission: true } };
          };
        };
      };
    };
  };
}>;

/** Include Prisma réutilisé pour charger les rôles et permissions */
const INCLUDE_ROLES_PERMISSIONS = {
  roles: {
    include: {
      role: {
        include: {
          permissions: { include: { permission: true } },
        },
      },
    },
  },
} satisfies Prisma.UtilisateurInclude;

type RefreshTokenStocke = Prisma.RefreshTokenGetPayload<{
  include: { utilisateur: { include: typeof INCLUDE_ROLES_PERMISSIONS } };
}>;

/**
 * En deçà, un jeton déjà remplacé est refusé sans révoquer la session, même si
 * la reprise est désactivée : deux onglets peuvent le présenter en même temps.
 */
const REUTILISATION_TOLEREE_MS = 60_000;

/** Attente d'une connexion : les sessions d'une classe expirent souvent ensemble. */
const ATTENTE_CONNEXION_MS = 5_000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly appareils: AppareilsConnusService,
  ) {}

  // ─────────────────────────────────────────────────────────────────────────────
  // Validation utilisateur (utilisée par LocalStrategy)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Valide les identifiants email/password d'un utilisateur.
   * Utilisée par LocalStrategy pour l'authentification Passport.
   *
   * @returns Profil utilisateur avec rôles et permissions, ou null si invalide
   */
  async validateUser(email: string, motDePasse: string): Promise<AuthenticatedUser | null> {
    const user = await this.prisma.utilisateur.findUnique({
      where: { email },
      include: INCLUDE_ROLES_PERMISSIONS,
    });

    const passwordValid = await comparerMotDePasse(motDePasse, user);
    if (!user || !user.estActif || !passwordValid) {
      return null;
    }

    return this.buildUserProfile(user);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Authentification
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * @param jetonAppareil Cookie d'appareil connu, s'il y en a un : voir
   *   `AppareilsConnusService`.
   */
  async login(dto: LoginDto, jetonAppareil?: unknown): Promise<AuthTokens & { jetonAppareil?: string }> {
    const user = await this.prisma.utilisateur.findUnique({
      where: { email: dto.email },
      include: INCLUDE_ROLES_PERMISSIONS,
    });

    // Comparé avant tout refus, même quand le résultat ne servira pas : la
    // durée de la réponse ne doit pas distinguer les cas ci-dessous.
    const passwordValid = await comparerMotDePasse(dto.motDePasse, user);

    // ─────────────────────────────────────────────────────────────────────
    // CAS 1 : Compte inexistant
    // ─────────────────────────────────────────────────────────────────────
    if (!user) {
      // Créer un audit log avec utilisateurId = null
      await this.createAuditLog({
        utilisateurId: null,
        action: 'LOGIN_FAILED',
        details: { email: dto.email, raison: 'Compte inexistant' },
      });

      // Message générique pour éviter l'énumération d'utilisateurs
      throw new UnauthorizedException('Identifiants invalides');
    }

    // ─────────────────────────────────────────────────────────────────────
    // CAS 2 : Compte désactivé
    // ─────────────────────────────────────────────────────────────────────
    if (!user.estActif) {
      await this.createAuditLog({
        utilisateurId: user.id,
        action: 'LOGIN_FAILED',
        details: { email: user.email, raison: 'Compte désactivé' },
      });

      throw new UnauthorizedException('Identifiants invalides');
    }

    // ─────────────────────────────────────────────────────────────────────
    // CAS 3 : Compte verrouillé
    // ─────────────────────────────────────────────────────────────────────
    // Un appareil déjà utilisé pour ce compte peut encore essayer, dans la
    // limite de son propre plafond d'échecs.
    const appareil = this.appareils.reconnaitre(jetonAppareil, user);
    const verrouille = user.lockedUntil !== null && user.lockedUntil > new Date();
    if (verrouille && (!appareil || (await this.appareils.plafondAtteint(appareil)))) {
      await this.createAuditLog({
        utilisateurId: user.id,
        action: 'LOGIN_FAILED',
        details: {
          email: user.email,
          raison: 'Compte verrouillé',
          lockedUntil: user.lockedUntil?.toISOString(),
        },
      });

      throw new UnauthorizedException('Identifiants invalides');
    }

    // Si le verrouillage a expiré, on le réinitialise (ce sera fait après succès)

    // ─────────────────────────────────────────────────────────────────────
    // CAS 4 & 5 : Vérification du mot de passe
    // ─────────────────────────────────────────────────────────────────────
    if (!passwordValid) {
      if (appareil) await this.appareils.signalerEchec(appareil);
      if (verrouille) {
        // Déjà verrouillé : le compteur du compte ne bouge pas, comme pour les
        // tentatives refusées plus haut.
        await this.createAuditLog({
          utilisateurId: user.id,
          action: 'LOGIN_FAILED',
          details: { email: user.email, raison: 'Mot de passe incorrect', compteVerrouille: true, appareilConnu: true },
        });
        throw new UnauthorizedException('Identifiants invalides');
      }

      // Incrémenter loginAttempts de manière atomique
      const updatedUser = await this.prisma.utilisateur.update({
        where: { id: user.id },
        data: {
          loginAttempts: { increment: 1 },
        },
        select: { loginAttempts: true },
      });

      const newLoginAttempts = updatedUser.loginAttempts;

      // Si on atteint 5 échecs, on verrouille le compte
      if (newLoginAttempts >= 5) {
        const lockedUntil = new Date();
        lockedUntil.setMinutes(lockedUntil.getMinutes() + 15); // 15 minutes

        await this.prisma.utilisateur.update({
          where: { id: user.id },
          data: {
            lockedUntil,
          },
        });

        // Créer un audit log ACCOUNT_LOCKED
        await this.createAuditLog({
          utilisateurId: user.id,
          action: 'ACCOUNT_LOCKED',
          details: {
            email: user.email,
            loginAttempts: newLoginAttempts,
            lockedUntil: lockedUntil.toISOString(),
          },
        });

        this.logger.warn(
          `Compte verrouillé après ${newLoginAttempts} tentatives : ${user.email}`,
        );
      }

      // Créer un audit log LOGIN_FAILED
      await this.createAuditLog({
        utilisateurId: user.id,
        action: 'LOGIN_FAILED',
        details: {
          email: user.email,
          raison: 'Mot de passe incorrect',
          loginAttempts: newLoginAttempts,
        },
      });

      throw new UnauthorizedException('Identifiants invalides');
    }

    // ─────────────────────────────────────────────────────────────────────
    // CAS 6 : Connexion réussie
    // ─────────────────────────────────────────────────────────────────────

    // Réinitialiser les compteurs et mettre à jour lastLoginAt. Pendant un
    // verrouillage, seul l'appareil connu passe : le verrou reste en place, sinon
    // chaque connexion du titulaire rendrait cinq essais à l'attaquant.
    await this.prisma.utilisateur.update({
      where: { id: user.id },
      data: {
        ...(!verrouille && { loginAttempts: 0, lockedUntil: null }),
        lastLoginAt: new Date(),
      },
    });

    // Empreinte plus faible que le coût actuel (comptes du seed) : recalculée
    // tant que le mot de passe est connu. Même mot de passe, sessions gardées.
    // Le filtre sur l'ancienne empreinte évite d'écraser un changement de mot
    // de passe fait au même moment.
    let { motDePasseHash } = user;
    if (empreinteARenforcer(motDePasseHash)) {
      const renforcee = await bcrypt.hash(dto.motDePasse, BCRYPT_ROUNDS);
      const { count } = await this.prisma.utilisateur.updateMany({
        where: { id: user.id, motDePasseHash },
        data: { motDePasseHash: renforcee },
      });
      if (count === 1) motDePasseHash = renforcee;
    }

    // Générer les tokens
    const profile = this.buildUserProfile(user);
    const tokens = await this.generateTokens(profile);

    // Stocker le refresh token
    await this.storeRefreshToken(user.id, tokens.refreshToken);

    // Créer un audit log LOGIN_SUCCESS
    await this.createAuditLog({
      utilisateurId: user.id,
      action: 'LOGIN_SUCCESS',
      details: { email: user.email, ...(verrouille && { compteVerrouille: true, appareilConnu: true }) },
    });

    this.logger.log(`Connexion réussie : ${user.email}`);
    return { ...tokens, jetonAppareil: this.appareils.emettre({ ...user, motDePasseHash }, appareil) };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Rafraîchissement des tokens
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Rotation du refresh token : chaque jeton ne sert qu'une fois.
   *
   * Réponse perdue (réseau instable) : le navigateur ne détient que l'ancien
   * jeton, déjà remplacé. Présenté dans le délai de reprise, il permet de
   * recevoir une nouvelle fois LE MÊME successeur, à condition que celui-ci
   * n'ait été ni utilisé ni révoqué. L'ancien jeton reste révoqué : aucun jeton
   * n'est réactivé, aucune révocation (déconnexion, compte désactivé, mot de
   * passe changé) n'est annulée, puisqu'elle porte sur le successeur.
   *
   * Passé ce délai, un jeton déjà remplacé est considéré comme volé : toute la
   * session est révoquée, successeur compris.
   */
  async refresh(dto: RefreshTokenDto): Promise<AuthTokens> {
    // Signature et type vérifiés avant tout accès à la base.
    const payload = this.verifyRefreshToken(dto.refreshToken);
    const tokenHash = this.sha256(dto.refreshToken);

    // Un refus ne lève pas d'exception dans la transaction : la révocation
    // d'une session réutilisée serait annulée avec elle.
    const tokens = await this.prisma.$transaction(async (tx) => {
      const storedToken = await this.lireRefreshToken(tx, tokenHash);
      if (!storedToken || storedToken.expiresAt <= new Date() || !storedToken.utilisateur.estActif) {
        return null;
      }
      // Ne pas faire confiance au seul contenu du JWT.
      if (payload.sub !== storedToken.utilisateurId) {
        this.logger.warn(
          `Incohérence JWT/DB : JWT sub=${payload.sub}, DB utilisateurId=${storedToken.utilisateurId}`,
        );
        return null;
      }
      if (storedToken.isRevoked) return this.traiterJetonRemplace(tx, storedToken);

      // GARANTIE D'EXCLUSIVITÉ : PostgreSQL n'accorde cette mise à jour
      // conditionnelle qu'à une seule des requêtes concurrentes.
      const remplaceLe = new Date();
      const { count } = await tx.refreshToken.updateMany({
        where: { tokenHash, isRevoked: false },
        data: { isRevoked: true, remplaceLe },
      });
      if (count !== 1) {
        // Remplacé ou révoqué par une requête simultanée : état relu.
        const relu = await this.lireRefreshToken(tx, tokenHash);
        return relu && this.traiterJetonRemplace(tx, relu);
      }

      const refreshToken = await this.signerSuccesseur(storedToken, remplaceLe);
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7); // 7 jours
      await tx.refreshToken.create({
        data: {
          tokenHash: this.sha256(refreshToken),
          utilisateurId: storedToken.utilisateurId,
          familleId: storedToken.familleId ?? storedToken.id,
          expiresAt,
          isRevoked: false,
        },
      });
      return this.livrerRenouvellement(tx, storedToken.utilisateur, refreshToken, false);
    }, { maxWait: ATTENTE_CONNEXION_MS });

    // Message générique : la cause du refus n'est pas divulguée.
    if (!tokens) throw new UnauthorizedException('Token de rafraîchissement invalide');
    return tokens;
  }

  private lireRefreshToken(tx: Prisma.TransactionClient, tokenHash: string) {
    return tx.refreshToken.findUnique({
      where: { tokenHash },
      include: { utilisateur: { include: INCLUDE_ROLES_PERMISSIONS } },
    });
  }

  /** Jeton révoqué : reprise du successeur, refus simple, ou session volée. */
  private async traiterJetonRemplace(
    tx: Prisma.TransactionClient,
    jeton: RefreshTokenStocke,
  ): Promise<AuthTokens | null> {
    // Révoqué sans successeur : déconnexion, compte désactivé, mot de passe changé.
    if (!jeton.remplaceLe) return null;

    const ageMs = Date.now() - jeton.remplaceLe.getTime();
    const repriseMs = this.config.get<number>('jwt.refreshRepriseS', REPRISE_DEFAUT_S) * 1000;
    if (ageMs <= Math.max(repriseMs, REUTILISATION_TOLEREE_MS)) {
      if (ageMs > repriseMs || repriseMs === 0) return null;
      const refreshToken = await this.signerSuccesseur(jeton, jeton.remplaceLe);
      const successeur = await tx.refreshToken.findUnique({
        where: { tokenHash: this.sha256(refreshToken) },
        select: { isRevoked: true, expiresAt: true },
      });
      if (!successeur || successeur.isRevoked || successeur.expiresAt <= new Date()) return null;
      return this.livrerRenouvellement(tx, jeton.utilisateur, refreshToken, true);
    }

    const { count } = await tx.refreshToken.updateMany({
      where: { familleId: jeton.familleId ?? jeton.id, isRevoked: false },
      data: { isRevoked: true },
    });
    if (count > 0) {
      await tx.auditLog.create({
        data: {
          utilisateurId: jeton.utilisateurId,
          action: 'TOKEN_REVOKED',
          details: { raison: 'Réutilisation d’un jeton déjà remplacé', tokensRevoked: count },
        },
      });
      this.logger.warn(
        `Réutilisation d'un refresh token : session révoquée pour l'utilisateur ${jeton.utilisateurId}`,
      );
    }
    return null;
  }

  private async livrerRenouvellement(
    tx: Prisma.TransactionClient,
    utilisateur: UtilisateurAvecRoles,
    refreshToken: string,
    reprise: boolean,
  ): Promise<AuthTokens> {
    const accessToken = await this.signerAccessToken(this.buildUserProfile(utilisateur));
    await tx.auditLog.create({
      data: {
        utilisateurId: utilisateur.id,
        action: 'TOKEN_REFRESHED',
        details: { email: utilisateur.email, ...(reprise && { reprise }) },
      },
    });
    this.logger.log(`Tokens rafraîchis : ${utilisateur.email}`);
    return { accessToken, refreshToken };
  }

  /**
   * Successeur d'un jeton, toujours identique pour un même remplacement : il
   * peut être livré à nouveau sans jamais être stocké en clair. Sans le secret,
   * il ne se déduit pas de l'ancien jeton.
   */
  private signerSuccesseur(
    ancien: { tokenHash: string; utilisateurId: string },
    remplaceLe: Date,
  ): Promise<string> {
    const jti = createHmac('sha256', this.config.getOrThrow<string>('jwt.refreshSecret'))
      .update(`succession:${ancien.tokenHash}`)
      .digest('hex');
    return this.signerRefreshToken({
      sub: ancien.utilisateurId,
      type: 'refresh',
      jti,
      iat: Math.floor(remplaceLe.getTime() / 1000),
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Profil courant
  // ─────────────────────────────────────────────────────────────────────────────

  async getProfile(userId: string): Promise<AuthenticatedUser> {
    const user = await this.prisma.utilisateur.findUnique({
      where: { id: userId },
      include: INCLUDE_ROLES_PERMISSIONS,
    });

    if (!user) {
      throw new UnauthorizedException('Utilisateur introuvable');
    }

    return this.buildUserProfile(user);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Déconnexion
  // ─────────────────────────────────────────────────────────────────────────────

  async logout(userId: string): Promise<void> {
    // ═════════════════════════════════════════════════════════════════════
    // B5 — LOGOUT
    // ═════════════════════════════════════════════════════════════════════
    // Révoque tous les refresh tokens actifs de l'utilisateur et crée un
    // audit log LOGOUT.
    //
    // NOTE : L'access token reste valide jusqu'à son expiration naturelle
    // (15 min max). Il n'y a pas de blacklist côté serveur pour les access
    // tokens (stateless JWT).
    // ═════════════════════════════════════════════════════════════════════

    await this.prisma.$transaction(async (tx) => {
      // ───────────────────────────────────────────────────────────────────
      // 1. Révoquer tous les refresh tokens actifs de l'utilisateur
      // ───────────────────────────────────────────────────────────────────
      const revokeResult = await tx.refreshToken.updateMany({
        where: {
          utilisateurId: userId,
          isRevoked: false, // Révoquer uniquement les tokens actifs
        },
        data: {
          isRevoked: true,
        },
      });

      this.logger.log(
        `Déconnexion : ${revokeResult.count} refresh token(s) révoqué(s) pour utilisateur ${userId}`,
      );

      // ───────────────────────────────────────────────────────────────────
      // 2. Créer un audit log LOGOUT
      // ───────────────────────────────────────────────────────────────────
      // Note : On crée toujours l'audit log même si aucun token n'a été
      // révoqué (l'utilisateur peut se déconnecter plusieurs fois)
      await tx.auditLog.create({
        data: {
          utilisateurId: userId,
          action: 'LOGOUT',
          details: {
            tokensRevoked: revokeResult.count,
          },
        },
      });
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Méthodes privées
  // ─────────────────────────────────────────────────────────────────────────────

  private buildUserProfile(user: UtilisateurAvecRoles): AuthenticatedUser {
    const roles = user.roles.map((ur) => ur.role.nomRole);
    const permissions = [
      ...new Set(
        user.roles.flatMap((ur) =>
          ur.role.permissions.map((rp) => rp.permission.nomPermission),
        ),
      ),
    ];

    return {
      id: user.id,
      email: user.email,
      nom: user.nom,
      prenom: user.prenom,
      estActif: user.estActif,
      roles,
      permissions,
    };
  }

  private async generateTokens(user: AuthenticatedUser): Promise<AuthTokens> {
    // `jti` : identifiant unique par émission.
    //
    // Sans lui, le payload se réduit à { sub, type } et les seules parties
    // variables du JWT sont `iat` et `exp`, exprimés à la seconde. Deux
    // émissions pour le MÊME utilisateur dans la MÊME seconde produisent donc
    // un jeton identique au bit près, donc le même SHA-256, qui viole la
    // contrainte d'unicité sur RefreshToken.tokenHash. Cas nominal : un client
    // qui rafraîchit immédiatement après la connexion, ou deux connexions
    // simultanées — l'utilisateur recevait alors une erreur 500.
    //
    // `jti` n'est volontairement PAS vérifié dans verifyRefreshToken() : les
    // refresh tokens déjà émis n'en portent pas, et les invalider ferait
    // tomber toutes les sessions ouvertes au déploiement.
    const refreshPayload: RefreshPayload = {
      sub: user.id,
      type: 'refresh',
      jti: randomUUID(),
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.signerAccessToken(user),
      this.signerRefreshToken(refreshPayload),
    ]);

    return { accessToken, refreshToken };
  }

  private signerAccessToken(user: AuthenticatedUser): Promise<string> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      nom: user.nom,
      prenom: user.prenom,
      roles: user.roles,
      permissions: user.permissions,
    };
    return this.jwtService.signAsync(payload, {
      secret: this.config.get<string>('jwt.secret'),
      expiresIn: this.config.get<string>('jwt.expiresIn'),
    });
  }

  private signerRefreshToken(payload: RefreshPayload): Promise<string> {
    return this.jwtService.signAsync(payload, {
      secret: this.config.get<string>('jwt.refreshSecret'),
      expiresIn: this.config.get<string>('jwt.refreshExpiresIn'),
    });
  }

  /**
   * Stocke un hash SHA-256 du refresh token dans la table RefreshToken.
   *
   * Pourquoi SHA-256 et non bcrypt ?
   * - bcrypt tronque silencieusement les inputs à 72 octets (limitation interne de Blowfish).
   *   Un JWT refresh token fait ~200 caractères → seuls les 72 premiers octets seraient hashés,
   *   rendant la comparaison partiellement inefficace et la détection de réutilisation faillible.
   * - Le refresh token est généré par le système avec une haute entropie (signé HMAC-SHA256).
   *   SHA-256 est suffisant : l'attaquant ne peut pas le brute-forcer car il ne connaît pas
   *   JWT_REFRESH_SECRET. bcrypt ne bénéficie ici qu'à la marge.
   * - SHA-256 est <1ms vs ~300ms pour bcrypt 12 rounds — gain direct sur chaque login/refresh.
   */
  private async storeRefreshToken(userId: string, rawToken: string): Promise<void> {
    const hash = this.sha256(rawToken);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7 jours

    await this.prisma.refreshToken.create({
      data: {
        tokenHash: hash,
        utilisateurId: userId,
        familleId: randomUUID(),
        expiresAt,
        isRevoked: false,
      },
    });
  }

  private sha256(input: string): string {
    return createHash('sha256').update(input).digest('hex');
  }

  private verifyRefreshToken(token: string): RefreshPayload {
    try {
      const payload = this.jwtService.verify<RefreshPayload>(token, {
        secret: this.config.get<string>('jwt.refreshSecret'),
      });

      if (payload.type !== 'refresh') {
        throw new Error('Type de token invalide');
      }

      return payload;
    } catch {
      throw new UnauthorizedException('Token de rafraîchissement invalide ou expiré');
    }
  }

  /**
   * Crée un audit log pour une action d'authentification.
   *
   * IMPORTANT : Ne jamais enregistrer dans les details :
   * - Le mot de passe en clair
   * - L'access token
   * - Le refresh token brut
   */
  private async createAuditLog(params: {
    utilisateurId: string | null;
    action: AuditAction;
    details?: Prisma.InputJsonObject;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        utilisateurId: params.utilisateurId,
        action: params.action,
        details: params.details || {},
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      },
    });
  }
}
