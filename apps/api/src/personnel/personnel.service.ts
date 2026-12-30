import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { detailsModification, metaPagination } from '../academic/academic.helpers';
import { PerimetreService } from '../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import type { PaginationDto } from '../common/dto/pagination.dto';
import {
  ListComptesDisponiblesQueryDto,
  PaginatedComptesDisponiblesResponseDto,
  PaginatedDepartementsPersonnelResponseDto,
} from './dto/choix-personnel.dto';
import { CreatePersonnelDto } from './dto/create-personnel.dto';
import { FicheEnseignantDto } from './dto/fiche-enseignant.dto';
import { FicheTechnicienDto } from './dto/fiche-technicien.dto';
import { ListPersonnelQueryDto } from './dto/list-personnel-query.dto';
import {
  PaginatedPersonnelResponseDto,
  PersonnelResponseDto,
} from './dto/personnel.response.dto';
import { UpdatePersonnelDto } from './dto/update-personnel.dto';
import { ROLES_LECTURE_SANS_PERIMETRE_PERSONNEL } from './personnel.roles';

// ── Sélection Prisma ─────────────────────────────────────────────────────────

/**
 * Seule sélection utilisée par ce module. Le salaire n'y figure pas et ne
 * doit jamais y être ajouté : c'est la donnée sensible du modèle, réservée au
 * futur module de paie. Un test vérifie la liste exacte des clés.
 */
const PERSONNEL_SELECT = {
  id: true,
  userId: true,
  matricule: true,
  poste: true,
  statutEmploi: true,
  dateEmbauche: true,
  departementId: true,
  actif: true,
  createdAt: true,
  updatedAt: true,
  utilisateur: { select: { nom: true, prenom: true } },
  departement: { select: { id: true, nom: true } },
  enseignant: { select: { id: true, specialite: true, grade: true } },
  technicien: { select: { id: true, sousService: true } },
} satisfies Prisma.PersonnelSelect;

type PersonnelRow = Prisma.PersonnelGetPayload<{ select: typeof PERSONNEL_SELECT }>;

/** Une saisie peut attendre la fin d'une autre sur la même fiche. */
const OPTIONS_TX = { timeout: 15_000, maxWait: 5_000 };

/**
 * Construit la réponse champ par champ, sans propager la ligne Prisma : même
 * si la sélection venait à s'élargir, aucun champ non prévu (salaire compris)
 * ne pourrait atteindre le client.
 */
function versReponse(row: PersonnelRow): PersonnelResponseDto {
  return {
    id: row.id,
    utilisateurId: row.userId,
    nom: row.utilisateur.nom,
    prenom: row.utilisateur.prenom,
    matricule: row.matricule,
    poste: row.poste,
    statutEmploi: row.statutEmploi,
    departement: row.departement ? { id: row.departement.id, nom: row.departement.nom } : null,
    enseignant: row.enseignant
      ? { id: row.enseignant.id, specialite: row.enseignant.specialite, grade: row.enseignant.grade }
      : null,
    technicien: row.technicien
      ? { id: row.technicien.id, sousService: row.technicien.sousService }
      : null,
    dateEmbauche: row.dateEmbauche,
    actif: row.actif,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// ────────────────────────────────────────────────────────────────────────────

/**
 * Référentiel du personnel (chantier B-02).
 *
 * Règles :
 * - écriture réservée à `ADMIN` et `RH`, lecture élargie aux rôles
 *   d'encadrement (contrôlées par le contrôleur, voir `personnel.roles.ts`) ;
 * - une fiche par compte `Utilisateur` et un matricule unique (409), contrôlés
 *   avant l'écriture puis garantis par les contraintes d'unicité, dont la
 *   violation concurrente (P2002) est traduite en 409 ;
 * - aucune suppression physique : un départ se traduit par `actif = false` ;
 * - le salaire n'est jamais lu, écrit, renvoyé ni journalisé par ce module ;
 * - les fiches d'enseignant et de technicien complètent celle du personnel ;
 *   elles ne se suppriment pas, des cours, des notes ou des interventions
 *   pouvant s'y rattacher ;
 * - lecture filtrée par périmètre (B-03) : un CHEF_DEPARTEMENT ne voit que le
 *   personnel de son département ; une autre fiche répond 404 ;
 * - chaque création ou modification est journalisée dans la même transaction,
 *   la modification avec l'avant et l'après des champs fournis.
 */
@Injectable()
export class PersonnelService {
  private readonly logger = new Logger(PersonnelService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly perimetres: PerimetreService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(
    query: ListPersonnelQueryDto,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<PaginatedPersonnelResponseDto> {
    const restriction = await this.restriction(user);
    const where: Prisma.PersonnelWhereInput = {
      departementId: query.departementId,
      statutEmploi: query.statutEmploi,
      actif: query.actif,
      ...(query.enseignant !== undefined && {
        enseignant: query.enseignant ? { isNot: null } : { is: null },
      }),
      ...(query.q && {
        OR: [
          { utilisateur: { nom: { contains: query.q, mode: 'insensitive' } } },
          { utilisateur: { prenom: { contains: query.q, mode: 'insensitive' } } },
          { matricule: { contains: query.q, mode: 'insensitive' } },
          { poste: { contains: query.q, mode: 'insensitive' } },
        ],
      }),
      ...(restriction && { AND: [restriction] }),
    };

    const [rows, total] = await Promise.all([
      this.prisma.personnel.findMany({
        where,
        select: PERSONNEL_SELECT,
        orderBy: [
          { utilisateur: { nom: 'asc' } },
          { utilisateur: { prenom: 'asc' } },
          { matricule: 'asc' },
        ],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.personnel.count({ where }),
    ]);

    return { data: rows.map(versReponse), meta: metaPagination(total, query.page, query.limit) };
  }

  async findOne(
    id: string,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<PersonnelResponseDto> {
    return versReponse(await this.findRowOrThrow(id, await this.restriction(user)));
  }

  /** Comptes actifs sans fiche ; les étudiants sont écartés, la liste sert aux ressources humaines. */
  async comptesDisponibles(
    query: ListComptesDisponiblesQueryDto,
  ): Promise<PaginatedComptesDisponiblesResponseDto> {
    const { page, limit } = query;
    const q = query.q?.trim();
    const where: Prisma.UtilisateurWhereInput = {
      estActif: true,
      personnel: null,
      etudiant: null,
      ...(q && {
        OR: [
          { nom: { contains: q, mode: 'insensitive' } },
          { prenom: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
        ],
      }),
    };
    const [data, total] = await Promise.all([
      this.prisma.utilisateur.findMany({
        where,
        select: { id: true, nom: true, prenom: true, email: true },
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.utilisateur.count({ where }),
    ]);
    return { data, meta: metaPagination(total, page, limit) };
  }

  async departements(query: PaginationDto): Promise<PaginatedDepartementsPersonnelResponseDto> {
    const { page, limit } = query;
    const [data, total] = await Promise.all([
      this.prisma.departement.findMany({
        select: { id: true, nom: true },
        orderBy: [{ nom: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.departement.count(),
    ]);
    return { data, meta: metaPagination(total, page, limit) };
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(dto: CreatePersonnelDto, actorId: string): Promise<PersonnelResponseDto> {
    await this.assertUtilisateurSansFiche(dto.utilisateurId);
    await this.assertMatriculeLibre(dto.matricule);
    if (dto.departementId !== undefined) await this.assertDepartementExiste(dto.departementId);

    try {
      const personnel = await this.prisma.$transaction(async (tx) => {
        const cree = await tx.personnel.create({
          data: {
            userId: dto.utilisateurId,
            matricule: dto.matricule,
            poste: dto.poste,
            statutEmploi: dto.statutEmploi,
            dateEmbauche: new Date(dto.dateEmbauche),
            departementId: dto.departementId ?? null,
          },
          select: PERSONNEL_SELECT,
        });

        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'Personnel',
          entityId: cree.id,
          actorId,
          details: {
            utilisateurId: cree.userId,
            matricule: cree.matricule,
            poste: cree.poste,
            statutEmploi: cree.statutEmploi,
            dateEmbauche: cree.dateEmbauche.toISOString(),
            departementId: cree.departementId,
          },
        });

        return cree;
      });

      this.logger.log(`Fiche du personnel créée : ${personnel.matricule}`);
      return versReponse(personnel);
    } catch (error) {
      throw this.traduireConflit(error, dto.matricule);
    }
  }

  // ── Mise à jour (désactivation comprise) ──────────────────────────────────

  async update(
    id: string,
    dto: UpdatePersonnelDto,
    actorId: string,
  ): Promise<PersonnelResponseDto> {
    const avant = await this.findRowOrThrow(id, null);

    const modifications = {
      matricule: dto.matricule,
      poste: dto.poste,
      statutEmploi: dto.statutEmploi,
      dateEmbauche: dto.dateEmbauche !== undefined ? new Date(dto.dateEmbauche) : undefined,
      departementId: dto.departementId,
      actif: dto.actif,
    };
    const details = detailsModification(avant, modifications);

    // Corps vide : rien à écrire, donc rien à journaliser.
    if (details.champsModifies.length === 0) return versReponse(avant);

    if (dto.matricule !== undefined && dto.matricule !== avant.matricule) {
      await this.assertMatriculeLibre(dto.matricule, id);
    }
    if (dto.departementId) await this.assertDepartementExiste(dto.departementId);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const modifie = await tx.personnel.update({
          where: { id },
          data: modifications,
          select: PERSONNEL_SELECT,
        });

        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'Personnel',
          entityId: id,
          actorId,
          details: { ...this.operation(avant.actif, dto.actif), ...details },
        });

        return versReponse(modifie);
      });
    } catch (error) {
      throw this.traduireConflit(error, dto.matricule ?? avant.matricule);
    }
  }

  // ── Fiche d'enseignant ────────────────────────────────────────────────────

  /**
   * Crée ou remplace la fiche d'enseignant d'une personne, qui peut alors être
   * titulaire de cours. Rejouer la même demande ne change rien et n'écrit rien.
   * Le rôle `ENSEIGNANT` du compte reste attribué par l'administration.
   */
  async definirEnseignant(
    id: string,
    dto: FicheEnseignantDto,
    actorId: string,
  ): Promise<PersonnelResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      const personnel = await this.verrouiller(tx, id);
      const avant = personnel.enseignant;
      if (!avant && !personnel.actif) {
        throw new ConflictException(
          'Cette fiche du personnel est désactivée : réactivez-la avant d’en faire un enseignant.',
        );
      }
      const valeurs = { specialite: dto.specialite, grade: dto.grade };
      if (avant && avant.specialite === valeurs.specialite && avant.grade === valeurs.grade) {
        return versReponse(personnel);
      }

      const enseignant = await tx.enseignant.upsert({
        where: { personnelId: id },
        create: { personnelId: id, ...valeurs },
        update: valeurs,
        select: PERSONNEL_SELECT.enseignant.select,
      });
      await this.audit.record(tx, {
        action: avant ? 'UPDATE' : 'CREATE',
        entity: 'Enseignant',
        entityId: enseignant.id,
        actorId,
        details: avant
          ? { personnelId: id, ...detailsModification(avant, valeurs) }
          : { personnelId: id, ...valeurs },
      });
      return versReponse({ ...personnel, enseignant });
    }, OPTIONS_TX);
  }

  // ── Fiche de technicien ───────────────────────────────────────────────────

  /**
   * Rattache une personne à un sous-service informatique, ou l'en change : elle
   * en traite alors les requêtes. Rejouer la même demande n'écrit rien. Le rôle
   * `TECHNICIEN` du compte reste attribué par l'administration.
   */
  async definirTechnicien(
    id: string,
    { sousService }: FicheTechnicienDto,
    actorId: string,
  ): Promise<PersonnelResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      const personnel = await this.verrouiller(tx, id);
      const avant = personnel.technicien;
      if (!avant && !personnel.actif) {
        throw new ConflictException(
          'Cette fiche du personnel est désactivée : réactivez-la avant de rattacher la personne au support informatique.',
        );
      }
      if (avant?.sousService === sousService) return versReponse(personnel);

      const technicien = await tx.technicien.upsert({
        where: { personnelId: id },
        create: { personnelId: id, sousService },
        update: { sousService },
        select: PERSONNEL_SELECT.technicien.select,
      });
      await this.audit.record(tx, {
        action: avant ? 'UPDATE' : 'CREATE',
        entity: 'Technicien',
        entityId: technicien.id,
        actorId,
        details: {
          personnelId: id,
          ...(avant ? detailsModification(avant, { sousService }) : { sousService }),
        },
      });
      return versReponse({ ...personnel, technicien });
    }, OPTIONS_TX);
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  /** Fiche verrouillée : deux saisies simultanées se suivent, l'audit garde le bon « avant ». */
  private async verrouiller(tx: Prisma.TransactionClient, id: string): Promise<PersonnelRow> {
    await tx.$queryRaw`SELECT "id" FROM "Personnel" WHERE "id" = ${id} FOR UPDATE`;
    const personnel = await tx.personnel.findUnique({ where: { id }, select: PERSONNEL_SELECT });
    if (!personnel) throw new NotFoundException(`Fiche du personnel introuvable (id: ${id})`);
    return personnel;
  }

  /** Restriction Prisma de l'appelant ; `null` = aucune (lecture complète). */
  private async restriction(
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<Prisma.PersonnelWhereInput | null> {
    const perimetre = await this.perimetres.pour(user, ROLES_LECTURE_SANS_PERIMETRE_PERSONNEL);
    return perimetre === null ? null : { departementId: { in: perimetre.departementIds } };
  }

  /** Hors périmètre ou inexistante : même 404, l'existence n'est pas révélée. */
  private async findRowOrThrow(
    id: string,
    restriction: Prisma.PersonnelWhereInput | null,
  ): Promise<PersonnelRow> {
    const personnel = await this.prisma.personnel.findUnique({
      where: { id, ...(restriction && { AND: [restriction] }) },
      select: PERSONNEL_SELECT,
    });
    if (!personnel) throw new NotFoundException(`Fiche du personnel introuvable (id: ${id})`);
    return personnel;
  }

  private async assertUtilisateurSansFiche(utilisateurId: string): Promise<void> {
    const utilisateur = await this.prisma.utilisateur.findUnique({
      where: { id: utilisateurId },
      select: { id: true, personnel: { select: { id: true } } },
    });
    if (!utilisateur) {
      throw new NotFoundException(`Compte utilisateur introuvable (id: ${utilisateurId})`);
    }
    if (utilisateur.personnel) {
      throw new ConflictException('Ce compte utilisateur a déjà une fiche du personnel');
    }
  }

  private async assertMatriculeLibre(matricule: string, excludeId?: string): Promise<void> {
    const existant = await this.prisma.personnel.findUnique({
      where: { matricule },
      select: { id: true },
    });
    if (existant && existant.id !== excludeId) {
      throw new ConflictException(`Le matricule "${matricule}" est déjà utilisé`);
    }
  }

  private async assertDepartementExiste(departementId: string): Promise<void> {
    const departement = await this.prisma.departement.findUnique({
      where: { id: departementId },
      select: { id: true },
    });
    if (!departement) {
      throw new NotFoundException(`Département introuvable (id: ${departementId})`);
    }
  }

  /**
   * Qualifie un changement d'état dans l'audit, pour retrouver d'un coup
   * d'œil quand et par qui une fiche a été désactivée ou réactivée.
   */
  private operation(
    actifAvant: boolean,
    actifDemande: boolean | undefined,
  ): { operation?: 'DESACTIVATION' | 'REACTIVATION' } {
    if (actifDemande === false && actifAvant) return { operation: 'DESACTIVATION' };
    if (actifDemande === true && !actifAvant) return { operation: 'REACTIVATION' };
    return {};
  }

  /**
   * Une violation d'unicité survenue malgré les contrôles préalables (deux
   * requêtes simultanées) devient un 409 explicite plutôt que le message
   * générique du filtre global. La cible de la contrainte indique s'il s'agit
   * du compte (`userId`) ou du matricule.
   */
  private traduireConflit(error: unknown, matricule: string): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const cible = error.meta?.target;
      const surCompte = Array.isArray(cible)
        ? cible.includes('userId')
        : typeof cible === 'string' && cible.includes('userId');
      return new ConflictException(
        surCompte
          ? 'Ce compte utilisateur a déjà une fiche du personnel'
          : `Le matricule "${matricule}" est déjà utilisé`,
      );
    }
    return error;
  }
}
