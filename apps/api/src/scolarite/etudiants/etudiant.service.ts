import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { AuditService } from '../../common/audit/audit.service';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../database/prisma/prisma.service';
import { UsersService } from '../../identity/users/users.service';
import { CreateEtudiantDto } from './dto/create-etudiant.dto';
import {
  EtudiantListItemDto,
  EtudiantResponseDto,
  PaginatedEtudiantResponseDto,
} from './dto/etudiant.response.dto';
import { ListEtudiantQueryDto } from './dto/list-etudiant-query.dto';
import { PaginatedMesInscriptionsDto } from './dto/mes-inscriptions.dto';
import { UpdateEtudiantDto } from './dto/update-etudiant.dto';
import { etudiantsContenant } from './recherche-etudiants';

// ── Sélections Prisma ────────────────────────────────────────────────────────

const ETUDIANT_LIST_SELECT = {
  id: true,
  matriculeUnique: true,
  ine: true,
  utilisateur: { select: { nom: true, prenom: true } },
} satisfies Prisma.EtudiantSelect;

const ETUDIANT_DETAIL_SELECT = {
  id: true,
  userId: true,
  matriculeUnique: true,
  ine: true,
  dateNaissance: true,
  telephone: true,
  createdAt: true,
  updatedAt: true,
  utilisateur: { select: { nom: true, prenom: true, email: true, estActif: true } },
} satisfies Prisma.EtudiantSelect;

type EtudiantListRow = Prisma.EtudiantGetPayload<{ select: typeof ETUDIANT_LIST_SELECT }>;
type EtudiantDetailRow = Prisma.EtudiantGetPayload<{ select: typeof ETUDIANT_DETAIL_SELECT }>;

/** Identité d'un étudiant à créer, date de naissance déjà vérifiée. */
export type DonneesEtudiant = Pick<
  CreateEtudiantDto,
  'nom' | 'prenom' | 'email' | 'telephone' | 'ine'
> & { dateNaissance: Date };

/** Rôle et mot de passe haché (inconnu de tous) d'un compte étudiant inactif. */
export interface CompteInitial {
  roleEtudiantId: string;
  motDePasseHash: string;
}

/** Rôle attribué au compte créé avec l'étudiant. */
export const ROLE_ETUDIANT = 'ETUDIANT';

/** Octets aléatoires du mot de passe initial (jamais communiqué). */
const OCTETS_MOT_DE_PASSE_INITIAL = 32;

// ────────────────────────────────────────────────────────────────────────────

/**
 * Référentiel étudiant (P0-05). La Scolarité en est le service propriétaire
 * (REGLES_IMPLEMENTATION § 3 règle 1 et § 6.2).
 *
 * - Création : compte `Utilisateur` (rôle ETUDIANT, inactif) et `Etudiant` dans
 *   UNE transaction, avec l'audit. Pas de matricule : il est attribué par le
 *   workflow d'inscription au passage à INSCRIT.
 * - Modification : téléphone et INE. L'INE est historisé avec l'avant et
 *   l'après (§ 3 règle 5).
 * - Audit : jamais de date de naissance, de téléphone ni d'e-mail dans
 *   `details`.
 */
@Injectable()
export class EtudiantService {
  private readonly logger = new Logger(EtudiantService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(query: ListEtudiantQueryDto): Promise<PaginatedEtudiantResponseDto> {
    const [data, total] = query.q
      ? await this.rechercher(query.q, query)
      : await this.lister(query);

    return {
      data,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  /** Inscriptions du compte connecté, l'année la plus récente d'abord. */
  async mesInscriptions(userId: string, query: PaginationDto): Promise<PaginatedMesInscriptionsDto> {
    const where: Prisma.InscriptionWhereInput = { etudiant: { userId } };
    const [lignes, total] = await Promise.all([
      this.prisma.inscription.findMany({
        where,
        select: {
          anneeId: true,
          anneeUniversitaire: { select: { libelle: true } },
          classe: { select: { libelle: true, niveau: true, filiere: { select: { nom: true } } } },
        },
        orderBy: [{ anneeUniversitaire: { dateDebut: 'desc' } }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.inscription.count({ where }),
    ]);
    return {
      data: lignes.map((l) => ({
        anneeId: l.anneeId,
        anneeLibelle: l.anneeUniversitaire.libelle,
        classeLibelle: l.classe.libelle,
        niveau: l.classe.niveau,
        filiereNom: l.classe.filiere.nom,
      })),
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  private async lister(query: ListEtudiantQueryDto): Promise<[EtudiantListItemDto[], number]> {
    const [rows, total] = await Promise.all([
      this.prisma.etudiant.findMany({
        select: ETUDIANT_LIST_SELECT,
        orderBy: [
          { utilisateur: { nom: 'asc' } },
          { utilisateur: { prenom: 'asc' } },
          { id: 'asc' },
        ],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.etudiant.count(),
    ]);
    return [rows.map((row) => this.toListItem(row)), total];
  }

  private async rechercher(
    q: string,
    { page, limit }: ListEtudiantQueryDto,
  ): Promise<[EtudiantListItemDto[], number]> {
    const trouves = etudiantsContenant(q);
    const [data, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<EtudiantListItemDto[]>`
        SELECT e."id", u."nom", u."prenom", e."matriculeUnique" AS "matricule", e."ine"
        FROM "Etudiant" e
        JOIN "Utilisateur" u ON u."id" = e."userId"
        WHERE e."id" IN (${trouves})
        ORDER BY u."nom", u."prenom", e."id"
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      this.prisma.$queryRaw<[{ total: number }]>`
        SELECT COUNT(*)::int AS "total" FROM (${trouves}) trouves`,
    ]);
    return [data, total];
  }

  async findOne(id: string): Promise<EtudiantResponseDto> {
    return this.toDetail(await this.findRowOrThrow(id));
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(dto: CreateEtudiantDto, actorId: string): Promise<EtudiantResponseDto> {
    const dateNaissance = this.parseDateNaissance(dto.dateNaissance);

    // Contrôles préalables hors transaction : ils évitent un hachage bcrypt
    // inutile et donnent un message précis. La contrainte d'unicité en base
    // reste la garantie finale (course entre deux requêtes, cf. P2002 plus bas).
    await this.users.assertEmailFree(dto.email);
    if (dto.ine !== undefined) await this.assertIneLibre(dto.ine);
    const compteInitial = await this.preparerCompteInitial();

    try {
      const etudiant = await this.prisma.$transaction((tx) =>
        this.creerDansTransaction(tx, { ...dto, dateNaissance }, compteInitial, actorId),
      );

      this.logger.log(`Étudiant créé : ${etudiant.id} (compte ${etudiant.userId}, inactif)`);
      return this.toDetail(etudiant);
    } catch (error) {
      throw this.traduireConflit(error);
    }
  }

  /**
   * Rôle et mot de passe initial d'un compte étudiant créé par la Scolarité.
   *
   * Mot de passe aléatoire, haché puis oublié : le compte est inactif et
   * l'étudiant n'en a jamais connaissance. L'activation (définition du mot de
   * passe par l'étudiant) est une étape distincte. À appeler hors transaction :
   * le hachage est volontairement lent. Un import (S-02) peut réutiliser la
   * même valeur pour plusieurs comptes, puisque personne ne la connaît.
   */
  async preparerCompteInitial(): Promise<CompteInitial> {
    const roleEtudiantId = await this.findRoleEtudiantId();
    const motDePasseHash = await this.users.hashPassword(
      randomBytes(OCTETS_MOT_DE_PASSE_INITIAL).toString('base64url'),
    );
    return { roleEtudiantId, motDePasseHash };
  }

  /**
   * Crée le compte et l'étudiant dans la transaction de l'appelant, avec leurs
   * deux entrées d'audit. L'unicité (e-mail, INE) est garantie par la base :
   * l'appelant traduit l'éventuelle violation (P2002).
   */
  async creerDansTransaction(
    tx: Prisma.TransactionClient,
    donnees: DonneesEtudiant,
    { roleEtudiantId, motDePasseHash }: CompteInitial,
    actorId: string,
  ): Promise<EtudiantDetailRow> {
    const compte = await this.users.createAccountInTransaction(tx, {
      nom: donnees.nom,
      prenom: donnees.prenom,
      email: donnees.email,
      motDePasseHash,
      estActif: false,
      roleIds: [roleEtudiantId],
    });

    const cree = await tx.etudiant.create({
      data: {
        userId: compte.id,
        dateNaissance: donnees.dateNaissance,
        telephone: donnees.telephone ?? null,
        ine: donnees.ine ?? null,
      },
      select: ETUDIANT_DETAIL_SELECT,
    });

    // Deux entrées : le compte (ce qui est arrivé à cet utilisateur) et
    // l'étudiant (l'objet maître de la Scolarité). Aucune donnée
    // personnelle : ni nom, ni e-mail, ni date de naissance, ni téléphone.
    await this.audit.record(tx, {
      action: 'CREATE',
      entity: 'Utilisateur',
      entityId: compte.id,
      actorId,
      details: {
        origine: 'Etudiant',
        etudiantId: cree.id,
        roles: [ROLE_ETUDIANT],
        estActif: false,
      },
    });

    await this.audit.record(tx, {
      action: 'CREATE',
      entity: 'Etudiant',
      entityId: cree.id,
      actorId,
      details: {
        utilisateurId: compte.id,
        // Valeur initiale de l'identifiant national : point de départ de
        // l'historique de l'INE, dont chaque modification porte l'avant et
        // l'après.
        ine: cree.ine,
        compteActif: false,
      },
    });

    return cree;
  }

  // ── Mise à jour ───────────────────────────────────────────────────────────

  async update(id: string, dto: UpdateEtudiantDto, actorId: string): Promise<EtudiantResponseDto> {
    if (dto.telephone === undefined && dto.ine === undefined) {
      throw new BadRequestException('Aucun champ à modifier (téléphone ou INE attendu)');
    }

    const avant = await this.findRowOrThrow(id);

    // Seuls les champs dont la valeur change réellement sont écrits et
    // journalisés : renvoyer la valeur actuelle n'est pas une modification.
    const telephoneModifie = dto.telephone !== undefined && dto.telephone !== avant.telephone;
    const ineModifie = dto.ine !== undefined && dto.ine !== avant.ine;

    if (!telephoneModifie && !ineModifie) {
      return this.toDetail(avant);
    }

    if (ineModifie && dto.ine) await this.assertIneLibre(dto.ine, id);

    const champsModifies = [
      ...(telephoneModifie ? ['telephone'] : []),
      ...(ineModifie ? ['ine'] : []),
    ];

    try {
      const etudiant = await this.prisma.$transaction(async (tx) => {
        const modifie = await tx.etudiant.update({
          where: { id },
          data: {
            ...(telephoneModifie && { telephone: dto.telephone }),
            ...(ineModifie && { ine: dto.ine }),
          },
          select: ETUDIANT_DETAIL_SELECT,
        });

        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'Etudiant',
          entityId: id,
          actorId,
          // Le téléphone n'apparaît que par son nom de champ (donnée
          // personnelle). L'INE, identifiant de référence, est historisé avec
          // l'ancienne et la nouvelle valeur (REGLES § 3 règle 5).
          details: {
            champsModifies,
            ...(ineModifie && {
              avant: { ine: avant.ine },
              apres: { ine: dto.ine ?? null },
            }),
          },
        });

        return modifie;
      });

      return this.toDetail(etudiant);
    } catch (error) {
      throw this.traduireConflit(error);
    }
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private async findRowOrThrow(id: string): Promise<EtudiantDetailRow> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { id },
      select: ETUDIANT_DETAIL_SELECT,
    });
    if (!etudiant) throw new NotFoundException(`Étudiant introuvable (id: ${id})`);
    return etudiant;
  }

  private async assertIneLibre(ine: string, excludeId?: string): Promise<void> {
    const existant = await this.prisma.etudiant.findUnique({
      where: { ine },
      select: { id: true },
    });
    if (existant && existant.id !== excludeId) {
      throw new ConflictException(`L'INE "${ine}" est déjà attribué à un autre étudiant`);
    }
  }

  private async findRoleEtudiantId(): Promise<string> {
    const role = await this.prisma.role.findUnique({
      where: { nomRole: ROLE_ETUDIANT },
      select: { id: true },
    });
    if (!role) {
      // Erreur de configuration, pas de la requête : le référentiel des rôles
      // n'a pas été initialisé (seed).
      this.logger.error(`Rôle ${ROLE_ETUDIANT} absent : le seed des rôles n'a pas été exécuté`);
      throw new InternalServerErrorException(
        `Le rôle ${ROLE_ETUDIANT} n'existe pas : création d'étudiant impossible`,
      );
    }
    return role.id;
  }

  /** Date seule (AAAA-MM-JJ, déjà validée par le DTO), à minuit UTC, et passée. */
  private parseDateNaissance(valeur: string): Date {
    const date = new Date(`${valeur}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== valeur) {
      throw new BadRequestException('Date de naissance invalide');
    }
    if (date.getTime() >= Date.now()) {
      throw new BadRequestException('La date de naissance doit être dans le passé');
    }
    return date;
  }

  /**
   * Une violation d'unicité survenue malgré les contrôles préalables (deux
   * requêtes simultanées) devient un 409 explicite plutôt que le message
   * générique du filtre global.
   */
  private traduireConflit(error: unknown): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const cibles = ([] as string[]).concat((error.meta?.target as string[] | string) ?? []);
      if (cibles.some((c) => c.includes('ine'))) {
        return new ConflictException('Cet INE est déjà attribué à un autre étudiant');
      }
      if (cibles.some((c) => c.includes('email'))) {
        return new ConflictException('Cette adresse e-mail est déjà utilisée');
      }
    }
    return error;
  }

  private toListItem(row: EtudiantListRow): EtudiantListItemDto {
    return {
      id: row.id,
      nom: row.utilisateur.nom,
      prenom: row.utilisateur.prenom,
      matricule: row.matriculeUnique,
      ine: row.ine,
    };
  }

  private toDetail(row: EtudiantDetailRow): EtudiantResponseDto {
    return {
      id: row.id,
      utilisateurId: row.userId,
      nom: row.utilisateur.nom,
      prenom: row.utilisateur.prenom,
      email: row.utilisateur.email,
      compteActif: row.utilisateur.estActif,
      matricule: row.matriculeUnique,
      ine: row.ine,
      dateNaissance: row.dateNaissance,
      telephone: row.telephone,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
