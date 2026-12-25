import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { cleCompteur } from './cle-compteur';
import type { ConfigLimitation } from './limitation.config';
import { STOCKAGE_COMPTEURS, type StockageCompteurs } from './limitation.stockage';

export const COOKIE_APPAREIL = 'appareilConnu';

interface JetonAppareil {
  sub: string;
  type: 'appareil';
  jti: string;
  /** Adresse e-mail du compte, sous forme d'empreinte. */
  compte: string;
  /** Mot de passe en vigueur à l'émission, sous forme d'empreinte. */
  secret: string;
}

/** Appareil dont le jeton est authentique et porte sur l'adresse saisie. */
export interface AppareilConnu {
  id: string;
  jeton: JetonAppareil;
}

interface Compte {
  id: string;
  email: string;
  motDePasseHash: string;
}

/**
 * Appareils depuis lesquels un compte s'est déjà connecté.
 *
 * Cinq échecs verrouillent un compte pour tout le monde : n'importe qui peut
 * donc bloquer celui d'un autre. Un appareil connu garde l'accès pendant un
 * verrouillage, avec son propre plafond d'échecs. Il ne dispense jamais du mot
 * de passe, et le verrouillage reste entier pour tout autre appareil.
 *
 * Rien n'est stocké côté serveur : le jeton signé vit dans un cookie HttpOnly.
 * Changer le mot de passe ou l'adresse e-mail l'invalide.
 */
@Injectable()
export class AppareilsConnusService {
  constructor(
    @Inject(STOCKAGE_COMPTEURS) private readonly stockage: StockageCompteurs,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  /** Durée de vie du cookie ; 0 : fonction désactivée. */
  get dureeMs(): number {
    return this.limitation.appareilConnuJours * 24 * 60 * 60 * 1000;
  }

  /** Signature, type, expiration et adresse e-mail vérifiés, sans accès à la base. */
  lire(jeton: unknown, email: unknown): AppareilConnu | null {
    if (typeof jeton !== 'string' || typeof email !== 'string' || this.dureeMs === 0) return null;
    try {
      const contenu = this.jwt.verify<JetonAppareil>(jeton, { secret: this.secret });
      return contenu.type === 'appareil' && egaux(contenu.compte, this.empreinteEmail(email))
        ? { id: contenu.jti, jeton: contenu }
        : null;
    } catch {
      return null;
    }
  }

  /** Appareil connu de ce compte, et mot de passe inchangé depuis. */
  reconnaitre(jeton: unknown, compte: Compte | null): AppareilConnu | null {
    const appareil = compte && this.lire(jeton, compte.email);
    return appareil &&
      appareil.jeton.sub === compte.id &&
      egaux(appareil.jeton.secret, this.empreinte('secret', compte.motDePasseHash))
      ? appareil
      : null;
  }

  /** Nouveau jeton, ou jeton prolongé : un appareil garde son identifiant et son compteur. */
  emettre(compte: Compte, connu: AppareilConnu | null): string | undefined {
    if (this.dureeMs === 0) return undefined;
    const contenu: JetonAppareil = {
      sub: compte.id,
      type: 'appareil',
      jti: connu?.id ?? randomUUID(),
      compte: this.empreinteEmail(compte.email),
      secret: this.empreinte('secret', compte.motDePasseHash),
    };
    return this.jwt.sign(contenu, { secret: this.secret, expiresIn: this.dureeMs / 1000 });
  }

  async plafondAtteint(appareil: AppareilConnu): Promise<boolean> {
    const { totalHits } = await this.stockage.lire(this.cleEchecs(appareil));
    return totalHits >= this.limitation.quotas.connexionEchecsAppareil.max;
  }

  async signalerEchec(appareil: AppareilConnu): Promise<void> {
    await this.stockage.increment(
      this.cleEchecs(appareil),
      this.limitation.quotas.connexionEchecsAppareil.fenetreMs,
    );
  }

  private cleEchecs({ id }: AppareilConnu): string {
    return cleCompteur('connexionEchecsAppareil', id);
  }

  private empreinteEmail(email: string): string {
    return this.empreinte('compte', email.trim().toLowerCase());
  }

  private empreinte(usage: string, valeur: string): string {
    return createHmac('sha256', this.secret).update(`appareil|${usage}|${valeur}`).digest('base64url').slice(0, 27);
  }

  private get limitation(): ConfigLimitation {
    return this.config.getOrThrow<ConfigLimitation>('limitation');
  }

  /** Même secret que les refresh tokens ; `type` empêche de confondre les deux. */
  private get secret(): string {
    return this.config.getOrThrow<string>('jwt.refreshSecret');
  }
}

function egaux(a: unknown, b: string): boolean {
  return typeof a === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
