import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ActionMemoire,
  CategorieNotification,
  Prisma,
  QualiteJury,
  StatutMemoire,
  TypePieceMemoire,
} from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { PerimetreService, ROLES_A_PERIMETRE } from '../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import { PaginationDto } from '../common/dto/pagination.dto';
import { PrismaService } from '../database/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import {
  AbandonnerMemoireDto,
  AvisEncadrantDto,
  ChangerEncadrementDto,
  DeciderSujetDto,
  DeposerManuscritDto,
  ListMemoiresQueryDto,
  MembreJurySaisiDto,
  MemoireDetailDto,
  MemoireDto,
  ModifierMemoireDto,
  PaginatedMemoiresDto,
  PaginatedSujetsDto,
  ProgrammerSoutenanceDto,
  ProposerMemoireDto,
  RepertoireSujetsQueryDto,
  SaisirResultatDto,
  SujetProcheDto,
} from './dto/memoires.dto';
import { CONFIG_MEMOIRES, type ConfigMemoires } from './memoires.config';
import { ETATS_DEPART, type EtapeMemoire } from './memoires.etats';
import { normaliserSujet } from './sujet';

type Tx = Prisma.TransactionClient;
type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/** À quel titre un compte agit sur un mémoire. */
type Qualite = 'ETUDIANT' | 'ENCADRANT' | 'JURY' | 'GESTION' | 'DECISION' | 'LECTURE';

const ENTITE = 'Memoire';
const INTROUVABLE = 'Mémoire introuvable';
/** Une action notifie au plus quelques comptes, dont les rôles de gestion. */
const OPTIONS_TX = { timeout: 15_000, maxWait: 5_000 };
const SUJETS_PROCHES_MAX = 10;

const PERSONNE_SELECT = {
  id: true,
  userId: true,
  utilisateur: { select: { nom: true, prenom: true } },
} as const;

const MEMOIRE_SELECT = {
  id: true,
  sujet: true,
  statut: true,
  tour: true,
  seance: true,
  version: true,
  dateSoutenance: true,
  createdAt: true,
  filiereId: true,
  annee: { select: { libelle: true } },
  filiere: { select: { nom: true } },
  etudiant: { select: { ...PERSONNE_SELECT, matriculeUnique: true } },
  encadrant: { select: { ...PERSONNE_SELECT, actif: true } },
} satisfies Prisma.MemoireSelect;

const DETAIL_SELECT = {
  ...MEMOIRE_SELECT,
  problematique: true,
  encadrantSouhaite: true,
  coEncadrant: true,
  lieuSoutenance: true,
  jury: {
    select: {
      seance: true,
      qualite: true,
      nomExterne: true,
      personnel: { select: { ...PERSONNE_SELECT, actif: true } },
    },
    orderBy: [{ qualite: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  },
  pieces: {
    select: {
      type: true,
      tour: true,
      createdAt: true,
      fichier: { select: { id: true, nomOriginal: true, taille: true } },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
  journal: {
    select: { action: true, statut: true, tour: true, motif: true, acteurId: true, createdAt: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.MemoireSelect;

type MemoireRow = Prisma.MemoireGetPayload<{ select: typeof MEMOIRE_SELECT }>;
type DetailRow = Prisma.MemoireGetPayload<{ select: typeof DETAIL_SELECT }>;

/** Ce qu'une action produit, écrit avec l'historique et l'audit. */
interface Effet {
  action: ActionMemoire;
  statut?: StatutMemoire;
  data?: Prisma.MemoireUncheckedUpdateInput;
  motif?: string;
  details?: Record<string, unknown>;
  /** Comptes à prévenir (l'auteur de l'action est retiré) et message. */
  prevenir?: { comptes: Array<string | null | undefined>; gestion?: boolean; titre: string; message?: string };
}

/**
 * Mémoires de fin d'études (chantier R-01).
 *
 * Circuit : sujet proposé → validé, encadrant désigné → manuscrit → avis de
 * l'encadrant → soutenance programmée (jury) → résultat sur procès-verbal. Des
 * corrections ou un ajournement ouvrent un nouveau tour.
 *
 * Garanties :
 * - un sujet n'est traité qu'une fois, un étudiant n'a qu'un mémoire ouvert :
 *   contraintes uniques (`cleSujet`, `cleEtudiant`), valables aussi pour deux
 *   propositions simultanées ;
 * - chaque action verrouille le mémoire, vérifie son état et la version lue,
 *   puis écrit l'historique et l'audit dans la même transaction ;
 * - un mémoire hors de portée du compte répond 404 ; rien n'est supprimé.
 */
@Injectable()
export class MemoiresService implements OnModuleInit {
  /** Schéma de l'extension pg_trgm (« extensions » sur Supabase). */
  private schemaTrigrammes: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly perimetre: PerimetreService,
    private readonly storage: StorageService,
    @Inject(CONFIG_MEMOIRES) private readonly config: ConfigMemoires,
  ) {}

  onModuleInit(): void {
    this.storage.enregistrerRegleAcces(ENTITE, async (utilisateur, fichier) => {
      // Le rattachement se vérifie ici : entity/entityId ne prouvent rien seuls.
      const piece = await this.prisma.pieceMemoire.findUnique({
        where: { fichierId: fichier.id },
        select: { type: true, memoire: { select: DETAIL_SELECT } },
      });
      if (!piece || piece.memoire.id !== fichier.entityId) return false;
      const qualites = await this.qualites(utilisateur, piece.memoire);
      return piece.type === TypePieceMemoire.PROCES_VERBAL ? !etudiantSeul(qualites) : qualites.size > 0;
    });
  }

  // ── Habilitations ─────────────────────────────────────────────────────────

  /** Rôles qui consultent les mémoires des autres (à périmètre ou non). */
  rolesLecture(): readonly string[] {
    const { rolesGestion, rolesDecisionSujet, rolesLecture } = this.config;
    return [...new Set([...rolesGestion, ...rolesDecisionSujet, ...rolesLecture, ...ROLES_A_PERIMETRE])];
  }

  /**
   * Filières ouvertes au compte au titre de `roles` : `null` pour toutes. Un
   * rôle à périmètre, même configuré, reste limité au sien (B-03).
   */
  private async filieres(user: Appelant, roles: readonly string[]): Promise<string[] | null> {
    const tenus = user.roles.filter((role) => roles.includes(role));
    if (tenus.length === 0) return [];
    const sansRestriction = roles.filter((role) => !(ROLES_A_PERIMETRE as readonly string[]).includes(role));
    const perimetre = await this.perimetre.pour({ id: user.id, roles: tenus }, sansRestriction);
    return perimetre && perimetre.filiereIds;
  }

  private async habilite(user: Appelant, roles: readonly string[], filiereId: string): Promise<boolean> {
    const filieres = await this.filieres(user, roles);
    return filieres === null || filieres.includes(filiereId);
  }

  private async qualites(user: Appelant, m: DetailRow): Promise<Set<Qualite>> {
    const qualites = new Set<Qualite>();
    if (m.etudiant.userId === user.id) qualites.add('ETUDIANT');
    if (m.encadrant?.userId === user.id && m.encadrant.actif) qualites.add('ENCADRANT');
    if (m.jury.some((j) => j.seance === m.seance && j.personnel?.userId === user.id && j.personnel.actif)) {
      qualites.add('JURY');
    }
    const [gestion, decision, lecture] = await Promise.all([
      this.habilite(user, this.config.rolesGestion, m.filiereId),
      this.habilite(user, this.config.rolesDecisionSujet, m.filiereId),
      this.habilite(user, this.rolesLecture(), m.filiereId),
    ]);
    if (gestion) qualites.add('GESTION');
    if (decision) qualites.add('DECISION');
    if (lecture) qualites.add('LECTURE');
    return qualites;
  }

  // ── Sujet ─────────────────────────────────────────────────────────────────

  /** Proposition par l'étudiant, ou saisie pour lui par un rôle de gestion. */
  async proposer(dto: ProposerMemoireDto, user: Appelant): Promise<MemoireDetailDto> {
    const cle = this.cleDuSujet(dto.sujet);
    const inscription = await this.prisma.inscription.findFirst({
      where: {
        estActive: true,
        anneeUniversitaire: { estActive: true },
        etudiant: dto.etudiantId ? { id: dto.etudiantId } : { userId: user.id },
      },
      select: {
        etudiantId: true,
        anneeId: true,
        classe: { select: { filiereId: true } },
        etudiant: { select: { userId: true } },
      },
    });
    const filieres = dto.etudiantId ? await this.filieres(user, this.config.rolesGestion) : null;
    if (filieres?.length === 0) {
      throw new ForbiddenException('Saisie pour un étudiant : rôle de gestion des mémoires requis');
    }
    if (!inscription || (filieres && !filieres.includes(inscription.classe.filiereId))) {
      throw new UnprocessableEntityException('Aucune inscription active pour l’année universitaire en cours');
    }
    const { etudiantId, anneeId } = inscription;
    const id = await this.prisma
      .$transaction(async (tx) => {
        const memoire = await tx.memoire.create({
          data: {
            etudiantId,
            anneeId,
            filiereId: inscription.classe.filiereId,
            sujet: dto.sujet,
            sujetNormalise: cle,
            cleSujet: cle,
            cleEtudiant: etudiantId,
            problematique: dto.problematique ?? null,
            encadrantSouhaite: dto.encadrantSouhaite ?? null,
          },
          select: { id: true, statut: true, tour: true },
        });
        await tx.journalMemoire.create({
          data: {
            memoireId: memoire.id,
            action: ActionMemoire.PROPOSITION,
            statut: memoire.statut,
            tour: memoire.tour,
            acteurId: user.id,
          },
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: ENTITE,
          entityId: memoire.id,
          actorId: user.id,
          details: { etudiantId, anneeId, sujet: dto.sujet },
        });
        await this.prevenir(tx, memoire.id, dto.sujet, user.id, {
          comptes: [inscription.etudiant.userId],
          gestion: true,
          titre: 'Sujet de mémoire proposé',
        });
        return memoire.id;
      }, OPTIONS_TX)
      .catch(traduireDoublon);
    return this.detail(id, user);
  }

  /** L'étudiant corrige sa proposition ; la gestion reformule aussi un sujet validé, avec motif. */
  async modifier(id: string, dto: ModifierMemoireDto, user: Appelant): Promise<MemoireDetailDto> {
    const cle = this.cleDuSujet(dto.sujet);
    return this.agir(id, 'modifier', dto.version, user, ['ETUDIANT', 'GESTION'], async (_tx, avant, qualites) => {
      if (avant.statut !== StatutMemoire.PROPOSE) {
        if (!qualites.has('GESTION')) {
          throw new ForbiddenException('Un sujet validé n’est reformulé que par la gestion des mémoires');
        }
        if (!dto.motif) throw new BadRequestException('motif : obligatoire pour reformuler un sujet validé');
      }
      return {
        action: ActionMemoire.MODIFICATION,
        motif: dto.motif,
        data: {
          sujet: dto.sujet,
          sujetNormalise: cle,
          cleSujet: cle,
          problematique: dto.problematique ?? null,
          encadrantSouhaite: dto.encadrantSouhaite ?? null,
        },
        details: { avant: avant.sujet, apres: dto.sujet },
        prevenir: {
          comptes: [avant.etudiant.userId, avant.encadrant?.userId],
          titre: 'Sujet de mémoire modifié',
          message: dto.sujet,
        },
      };
    });
  }

  async deciderSujet(id: string, dto: DeciderSujetDto, user: Appelant): Promise<MemoireDetailDto> {
    return this.agir(id, 'deciderSujet', dto.version, user, ['DECISION'], async (tx, avant) => {
      if (dto.decision === 'REFUSE') {
        return {
          action: ActionMemoire.REFUS_SUJET,
          statut: StatutMemoire.REFUSE,
          motif: dto.motif,
          data: { cleSujet: null, cleEtudiant: null },
          prevenir: {
            comptes: [avant.etudiant.userId],
            titre: 'Sujet de mémoire refusé',
            message: `${avant.sujet} — motif : ${dto.motif as string}`,
          },
        };
      }
      const encadrant = await this.personnelDisponible(tx, dto.encadrantId as string, avant);
      return {
        action: ActionMemoire.VALIDATION_SUJET,
        statut: StatutMemoire.VALIDE,
        motif: dto.motif,
        data: { encadrantId: encadrant.id, coEncadrant: dto.coEncadrant ?? null },
        details: { encadrantId: encadrant.id },
        prevenir: { comptes: [avant.etudiant.userId, encadrant.userId], titre: 'Sujet de mémoire validé' },
      };
    });
  }

  async changerEncadrement(id: string, dto: ChangerEncadrementDto, user: Appelant): Promise<MemoireDetailDto> {
    return this.agir(id, 'changerEncadrement', dto.version, user, ['GESTION'], async (tx, avant) => {
      const encadrant = await this.personnelDisponible(tx, dto.encadrantId, avant);
      return {
        action: ActionMemoire.CHANGEMENT_ENCADREMENT,
        motif: dto.motif,
        data: { encadrantId: encadrant.id, coEncadrant: dto.coEncadrant ?? null },
        details: { avant: avant.encadrant?.id ?? null, apres: encadrant.id },
        prevenir: {
          comptes: [avant.etudiant.userId, avant.encadrant?.userId, encadrant.userId],
          titre: 'Encadrement du mémoire modifié',
        },
      };
    });
  }

  // ── Manuscrit ─────────────────────────────────────────────────────────────

  async deposer(id: string, dto: DeposerManuscritDto, user: Appelant): Promise<MemoireDetailDto> {
    return this.agir(id, 'deposer', dto.version, user, ['ETUDIANT', 'GESTION'], async (tx, avant) => {
      await this.joindre(tx, avant, dto.fichierId, TypePieceMemoire.MANUSCRIT, user.id);
      return {
        action: ActionMemoire.DEPOT,
        statut: StatutMemoire.DEPOSE,
        details: { fichierId: dto.fichierId },
        prevenir: {
          comptes: [avant.etudiant.userId, avant.encadrant?.userId],
          titre: 'Manuscrit de mémoire déposé',
        },
      };
    });
  }

  /** Seul l'encadrant autorise la soutenance ou demande des corrections. */
  async donnerAvis(id: string, dto: AvisEncadrantDto, user: Appelant): Promise<MemoireDetailDto> {
    return this.agir(id, 'donnerAvis', dto.version, user, ['ENCADRANT'], async (_tx, avant) => {
      const comptes = [avant.etudiant.userId];
      if (dto.avis === 'FAVORABLE') {
        return {
          action: ActionMemoire.AVIS_FAVORABLE,
          statut: StatutMemoire.AUTORISE,
          motif: dto.motif,
          prevenir: { comptes, gestion: true, titre: 'Soutenance de mémoire autorisée' },
        };
      }
      return {
        action: ActionMemoire.CORRECTIONS_DEMANDEES,
        statut: StatutMemoire.VALIDE,
        motif: dto.motif,
        data: { tour: avant.tour + 1 },
        prevenir: {
          comptes,
          titre: 'Corrections demandées sur le mémoire',
          message: `${avant.sujet} — ${dto.motif as string}`,
        },
      };
    });
  }

  // ── Soutenance ────────────────────────────────────────────────────────────

  /** Fixe ou refixe la soutenance. Une date passée est admise : saisie après coup. */
  async programmer(id: string, dto: ProgrammerSoutenanceDto, user: Appelant): Promise<MemoireDetailDto> {
    const dateSoutenance = new Date(dto.dateSoutenance);
    return this.agir(id, 'programmer', dto.version, user, ['GESTION'], async (tx, avant) => {
      const membres = await this.controlerJury(tx, dto.jury, avant);
      const seance = avant.seance + 1;
      await tx.membreJuryMemoire.createMany({
        data: dto.jury.map((membre) => ({
          memoireId: id,
          seance,
          qualite: membre.qualite,
          personnelId: membre.personnelId ?? null,
          nomExterne: membre.nomExterne ?? null,
        })),
      });
      return {
        action: ActionMemoire.PROGRAMMATION,
        statut: StatutMemoire.PROGRAMME,
        data: { seance, dateSoutenance, lieuSoutenance: dto.lieu },
        details: { seance, dateSoutenance: dateSoutenance.toISOString(), membres: dto.jury.length },
        prevenir: {
          comptes: [avant.etudiant.userId, avant.encadrant?.userId, ...membres.map((m) => m.userId)],
          titre: seance === 1 ? 'Soutenance de mémoire programmée' : 'Soutenance de mémoire reprogrammée',
          message: `${avant.sujet} — ${dateSoutenance.toISOString().slice(0, 16).replace('T', ' à ')} (UTC), ${dto.lieu}`,
        },
      };
    });
  }

  /** Résultat du jury, sur procès-verbal signé. Un ajournement ouvre un nouveau tour. */
  async saisirResultat(id: string, dto: SaisirResultatDto, user: Appelant): Promise<MemoireDetailDto> {
    return this.agir(id, 'saisirResultat', dto.version, user, ['GESTION'], async (tx, avant) => {
      if (!avant.dateSoutenance || avant.dateSoutenance > new Date()) {
        throw new UnprocessableEntityException('La soutenance n’a pas encore eu lieu');
      }
      await this.joindre(tx, avant, dto.fichierId, TypePieceMemoire.PROCES_VERBAL, user.id);
      const admis = dto.resultat === 'ADMIS';
      return {
        action: admis ? ActionMemoire.ADMISSION : ActionMemoire.AJOURNEMENT,
        statut: admis ? StatutMemoire.SOUTENU : StatutMemoire.VALIDE,
        motif: dto.motif,
        // Le sujet d'un mémoire soutenu reste pris ; l'étudiant, lui, est libéré.
        data: admis ? { cleEtudiant: null } : { tour: avant.tour + 1 },
        details: { seance: avant.seance, fichierId: dto.fichierId },
        prevenir: {
          comptes: [avant.etudiant.userId, avant.encadrant?.userId],
          titre: admis ? 'Mémoire soutenu : admis' : 'Mémoire ajourné',
          message: admis ? undefined : `${avant.sujet} — ${dto.motif as string}`,
        },
      };
    });
  }

  /** L'étudiant retire sa proposition ; ensuite, seule la gestion constate l'abandon. */
  async abandonner(id: string, dto: AbandonnerMemoireDto, user: Appelant): Promise<MemoireDetailDto> {
    return this.agir(id, 'abandonner', dto.version, user, ['ETUDIANT', 'GESTION'], async (_tx, avant, qualites) => {
      if (avant.statut !== StatutMemoire.PROPOSE && !qualites.has('GESTION')) {
        throw new ForbiddenException('Après la validation du sujet, l’abandon est constaté par la gestion');
      }
      return {
        action: ActionMemoire.ABANDON,
        statut: StatutMemoire.ABANDONNE,
        motif: dto.motif,
        data: { cleSujet: null, cleEtudiant: null },
        details: { depuis: avant.statut },
        prevenir: {
          comptes: [avant.etudiant.userId, avant.encadrant?.userId],
          titre: 'Mémoire abandonné',
          message: `${avant.sujet} — motif : ${dto.motif}`,
        },
      };
    });
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  async lister(query: ListMemoiresQueryDto, user: Appelant): Promise<PaginatedMemoiresDto> {
    const filieres = await this.filieres(user, this.rolesLecture());
    return this.page(query, {
      statut: query.statut,
      anneeId: query.anneeId,
      AND: [filieres ? { filiereId: { in: filieres } } : {}, { filiereId: query.filiereId }, contient(query.q)],
    });
  }

  async miens(query: PaginationDto, user: Appelant): Promise<PaginatedMemoiresDto> {
    return this.page(query, { etudiant: { userId: user.id } });
  }

  /** Mémoires que le compte encadre, ou dont il compose le jury en vigueur. */
  async encadres(query: PaginationDto, user: Appelant): Promise<PaginatedMemoiresDto> {
    const jurys = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT m."id" FROM "Memoire" m
      JOIN "MembreJuryMemoire" j ON j."memoireId" = m."id" AND j."seance" = m."seance"
      JOIN "Personnel" p ON p."id" = j."personnelId"
      WHERE p."userId" = ${user.id} AND p."actif"`;
    return this.page(query, {
      OR: [
        { encadrant: { is: { userId: user.id, actif: true } } },
        { id: { in: jurys.map((jury) => jury.id) } },
      ],
    });
  }

  async detail(id: string, user: Appelant): Promise<MemoireDetailDto> {
    const { memoire, qualites } = await this.visible(id, user);
    return versDetail(memoire, qualites);
  }

  /** Sujets déjà pris (ni refusés ni abandonnés), sans nom d'étudiant. */
  async repertoire(query: RepertoireSujetsQueryDto): Promise<PaginatedSujetsDto> {
    const { page, limit } = query;
    const where: Prisma.MemoireWhereInput = {
      cleSujet: { not: null },
      filiereId: query.filiereId,
      ...contient(query.q),
    };
    const [lignes, total] = await Promise.all([
      this.prisma.memoire.findMany({
        where,
        select: {
          id: true,
          sujet: true,
          statut: true,
          annee: { select: { libelle: true } },
          filiere: { select: { nom: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.memoire.count({ where }),
    ]);
    return {
      data: lignes.map(({ annee, filiere, ...m }) => ({ ...m, annee: annee.libelle, filiere: filiere.nom })),
      meta: metaPagination(total, page, limit),
    };
  }

  /**
   * Sujets ressemblants, les plus proches d'abord : mémoires suivis ici et
   * mémoires ou thèses de la Bibliothèque. Un signalement, pas un refus : une
   * personne juge. Les documents non diffusés de la Bibliothèque n'apparaissent
   * qu'aux rôles qui gèrent les mémoires ou décident des sujets.
   */
  async sujetsProches(sujet: string, user: Appelant): Promise<SujetProcheDto[]> {
    const cle = this.cleDuSujet(sujet);
    const { rolesGestion, rolesDecisionSujet, seuilRessemblance } = this.config;
    const tout = user.roles.some((role) => rolesGestion.includes(role) || rolesDecisionSujet.includes(role));
    const similarite = Prisma.raw(`"${(await this.schemaPgTrgm()).replace(/"/g, '""')}".similarity`);
    const seuil = seuilRessemblance / 100;
    // Titres de la Bibliothèque : accents français retirés comme par normaliserSujet.
    const titre = Prisma.sql`translate(lower(d."titre"), 'àâäçéèêëîïôöùûüÿ', 'aaaceeeeiioouuuy')`;
    const lignes = await this.prisma.$queryRaw<Array<Omit<SujetProcheDto, 'ressemblance'> & { score: number }>>`
      SELECT * FROM (
        SELECT m."sujet", a."libelle" AS "annee", f."nom" AS "filiere", 'MEMOIRE' AS "source",
               ${similarite}(m."sujetNormalise", ${cle})::float8 AS "score"
        FROM "Memoire" m
        JOIN "AnneeUniversitaire" a ON a."id" = m."anneeId"
        JOIN "Filiere" f ON f."id" = m."filiereId"
        WHERE m."cleSujet" IS NOT NULL
        UNION ALL
        SELECT d."titre", d."anneeUniversitaire", d."filiere", 'BIBLIOTHEQUE',
               ${similarite}(${titre}, ${cle})::float8
        FROM "DocumentAcademique" d
        WHERE ${tout} OR (d."diffusionAutorisee" AND (d."embargoJusqua" IS NULL OR d."embargoJusqua" <= NOW()))
      ) sujets
      WHERE "score" >= ${seuil}::float8
      ORDER BY "score" DESC, "sujet"
      LIMIT ${SUJETS_PROCHES_MAX}`;
    return lignes.map(({ score, ...ligne }) => ({ ...ligne, ressemblance: Math.round(score * 100) }));
  }

  // ── Outils ────────────────────────────────────────────────────────────────

  /**
   * Action sur un mémoire, en une transaction : droit, verrou de la ligne,
   * état et version lue, effet, historique, audit, notifications. Hors de
   * portée : 404 ; visible sans la qualité requise : 403.
   */
  private async agir(
    id: string,
    etape: EtapeMemoire,
    version: number,
    user: Appelant,
    requises: readonly Qualite[],
    preparer: (tx: Tx, avant: DetailRow, qualites: ReadonlySet<Qualite>) => Promise<Effet>,
  ): Promise<MemoireDetailDto> {
    const lu = await this.visible(id, user);
    if (!requises.some((qualite) => lu.qualites.has(qualite))) {
      throw new ForbiddenException('Action non autorisée sur ce mémoire');
    }
    await this.prisma
      .$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Memoire" WHERE "id" = ${id} FOR UPDATE`;
        const avant = await tx.memoire.findUniqueOrThrow({ where: { id }, select: DETAIL_SELECT });
        // La version avance à chaque action : si elle est celle qui vient d'être
        // lue, les droits calculés avant le verrou (encadrant, jury) tiennent.
        if (avant.version !== version || lu.memoire.version !== version) {
          throw new ConflictException('Le mémoire a été modifié entre-temps : relire puis recommencer');
        }
        if (!ETATS_DEPART[etape].includes(avant.statut)) {
          throw new ConflictException(`Action impossible : le mémoire est ${avant.statut}`);
        }
        const effet = await preparer(tx, avant, lu.qualites);
        const statut = effet.statut ?? avant.statut;
        await tx.memoire.update({
          where: { id },
          data: { ...effet.data, statut, version: { increment: 1 } },
        });
        await tx.journalMemoire.create({
          data: {
            memoireId: id,
            action: effet.action,
            statut,
            tour: avant.tour,
            motif: effet.motif ?? null,
            acteurId: user.id,
          },
        });
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: ENTITE,
          entityId: id,
          actorId: user.id,
          details: { operation: effet.action, statut, tour: avant.tour, ...effet.details },
        });
        if (effet.prevenir) await this.prevenir(tx, id, avant.sujet, user.id, effet.prevenir);
      }, OPTIONS_TX)
      .catch(traduireDoublon);
    return this.detail(id, user);
  }

  private async visible(
    id: string,
    user: Appelant,
  ): Promise<{ memoire: DetailRow; qualites: ReadonlySet<Qualite> }> {
    const memoire = await this.prisma.memoire.findUnique({ where: { id }, select: DETAIL_SELECT });
    const qualites = memoire && (await this.qualites(user, memoire));
    if (!memoire || !qualites || qualites.size === 0) throw new NotFoundException(INTROUVABLE);
    return { memoire, qualites };
  }

  private cleDuSujet(sujet: string): string {
    const cle = normaliserSujet(sujet);
    if (cle.length < 5) throw new BadRequestException('sujet : trop peu de lettres pour identifier un sujet');
    return cle;
  }

  private async personnelDisponible(tx: Tx, personnelId: string, memoire: DetailRow) {
    const [personnel] = await this.personnelsDisponibles(tx, [personnelId], memoire);
    return personnel;
  }

  private async personnelsDisponibles(tx: Tx, ids: string[], memoire: DetailRow) {
    const personnels = await tx.personnel.findMany({
      where: { id: { in: ids }, actif: true, userId: { not: memoire.etudiant.userId } },
      select: { id: true, userId: true },
    });
    if (personnels.length !== ids.length) {
      throw new UnprocessableEntityException('Encadrant ou membre du jury : fiche du personnel inconnue ou inactive');
    }
    return personnels;
  }

  private async controlerJury(tx: Tx, jury: MembreJurySaisiDto[], memoire: DetailRow) {
    if (jury.length < this.config.juryMinimum) {
      throw new UnprocessableEntityException(`Jury : ${this.config.juryMinimum} membre(s) au minimum`);
    }
    if (jury.some((membre) => !membre.personnelId === !membre.nomExterne)) {
      throw new BadRequestException('Jury : chaque membre a soit personnelId, soit nomExterne');
    }
    if (jury.filter((membre) => membre.qualite === QualiteJury.PRESIDENT).length !== 1) {
      throw new UnprocessableEntityException('Jury : un président, et un seul');
    }
    if (
      jury.some(
        (m) => m.qualite === QualiteJury.ENCADRANT && m.personnelId && m.personnelId !== memoire.encadrant?.id,
      )
    ) {
      throw new UnprocessableEntityException('Jury : l’encadrant indiqué n’est pas celui du mémoire');
    }
    const cles = jury.map((membre) => membre.personnelId ?? normaliserSujet(membre.nomExterne as string));
    if (new Set(cles).size !== cles.length) {
      throw new UnprocessableEntityException('Jury : une même personne y figure deux fois');
    }
    const internes = jury.flatMap((membre) => (membre.personnelId ? [membre.personnelId] : []));
    return internes.length > 0 ? this.personnelsDisponibles(tx, internes, memoire) : [];
  }

  private async joindre(
    tx: Tx,
    memoire: DetailRow,
    fichierId: string,
    type: TypePieceMemoire,
    acteurId: string,
  ): Promise<void> {
    const fichier = await tx.fichierStocke.findUnique({
      where: { id: fichierId },
      select: { deposeParId: true, entity: true, entityId: true, pieceMemoire: { select: { id: true } } },
    });
    if (!fichier || fichier.deposeParId !== acteurId) {
      throw new NotFoundException('Fichier introuvable parmi vos dépôts');
    }
    if (fichier.entity !== ENTITE || fichier.entityId !== memoire.id) {
      throw new UnprocessableEntityException(
        'Le fichier doit être déposé pour ce mémoire (entity=Memoire, entityId=son identifiant)',
      );
    }
    if (fichier.pieceMemoire) throw new ConflictException('Fichier déjà joint à ce mémoire');
    await tx.pieceMemoire.create({
      data: { memoireId: memoire.id, fichierId, type, tour: memoire.tour, ajouteeParId: acteurId },
    });
  }

  private async prevenir(
    tx: Tx,
    id: string,
    sujet: string,
    acteurId: string,
    { comptes, gestion, titre, message }: NonNullable<Effet['prevenir']>,
  ): Promise<void> {
    const destinataires = new Set(comptes.filter((compte): compte is string => !!compte));
    if (gestion) {
      // Un rôle à périmètre configuré en gestion n'est pas prévenu ici : il
      // recevrait aussi les mémoires des autres départements.
      const roles = [...this.config.rolesGestion, ...this.config.rolesDecisionSujet].filter(
        (role) => !(ROLES_A_PERIMETRE as readonly string[]).includes(role),
      );
      const gestionnaires = await tx.utilisateur.findMany({
        where: { estActif: true, roles: { some: { role: { nomRole: { in: roles } } } } },
        select: { id: true },
      });
      for (const compte of gestionnaires) destinataires.add(compte.id);
    }
    destinataires.delete(acteurId);
    if (destinataires.size === 0) return;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: [...destinataires],
        categorie: CategorieNotification.MEMOIRE,
        titre,
        message: (message ?? sujet).slice(0, 2000),
        lien: `/memoires/${id}`,
        entity: ENTITE,
        entityId: id,
      },
      acteurId,
    );
  }

  private async page(query: PaginationDto, where: Prisma.MemoireWhereInput): Promise<PaginatedMemoiresDto> {
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.memoire.findMany({
        where,
        select: MEMOIRE_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.memoire.count({ where }),
    ]);
    return { data: lignes.map(versMemoire), meta: metaPagination(total, page, limit) };
  }

  /** Lu une fois : l'extension est installée par la migration 20261228010000. */
  private schemaPgTrgm(): Promise<string> {
    this.schemaTrigrammes ??= this.prisma.$queryRaw<Array<{ nom: string }>>`
      SELECT n.nspname::text AS "nom" FROM pg_extension e
      JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pg_trgm'`
      .then(([schema]) => {
        if (!schema) throw new Error('Extension pg_trgm absente');
        return schema.nom;
      })
      .catch((erreur: unknown) => {
        this.schemaTrigrammes = null;
        throw erreur;
      });
    return this.schemaTrigrammes;
  }
}

/** Le procès-verbal et l'identité des acteurs restent internes pour l'étudiant. */
function etudiantSeul(qualites: ReadonlySet<Qualite>): boolean {
  return qualites.size === 0 || (qualites.size === 1 && qualites.has('ETUDIANT'));
}

function traduireDoublon(erreur: unknown): never {
  if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
    const cible = String(erreur.meta?.target ?? '');
    if (cible.includes('cleSujet')) {
      throw new ConflictException('Ce sujet est déjà pris : consulter le répertoire des sujets');
    }
    if (cible.includes('cleEtudiant')) {
      throw new ConflictException('Cet étudiant a déjà un mémoire en cours');
    }
  }
  throw erreur;
}

function contient(q: string | undefined): Prisma.MemoireWhereInput {
  return q ? { sujetNormalise: { contains: normaliserSujet(q) } } : {};
}

const personne = (p: { id: string; utilisateur: { nom: string; prenom: string } }) => ({
  id: p.id,
  nom: p.utilisateur.nom,
  prenom: p.utilisateur.prenom,
});

function versMemoire(m: MemoireRow): MemoireDto {
  return {
    id: m.id,
    sujet: m.sujet,
    statut: m.statut,
    tour: m.tour,
    version: m.version,
    annee: m.annee.libelle,
    filiere: m.filiere.nom,
    etudiant: { ...personne(m.etudiant), matricule: m.etudiant.matriculeUnique },
    encadrant: m.encadrant && personne(m.encadrant),
    dateSoutenance: m.dateSoutenance,
    creeLe: m.createdAt,
  };
}

function versDetail(m: DetailRow, qualites: ReadonlySet<Qualite>): MemoireDetailDto {
  const pourEtudiant = etudiantSeul(qualites);
  return {
    ...versMemoire(m),
    estEncadrant: qualites.has('ENCADRANT'),
    problematique: m.problematique,
    encadrantSouhaite: m.encadrantSouhaite,
    coEncadrant: m.coEncadrant,
    lieuSoutenance: m.lieuSoutenance,
    jury: m.jury
      .filter((membre) => membre.seance === m.seance)
      .map(({ qualite, personnel, nomExterne }) => ({
        qualite,
        nom: personnel ? `${personnel.utilisateur.prenom} ${personnel.utilisateur.nom}` : (nomExterne ?? ''),
        externe: !personnel,
        // Pour refixer une séance sans ressaisir tout le jury.
        ...(!pourEtudiant && { personnelId: personnel?.id ?? null }),
      })),
    pieces: m.pieces
      .filter((piece) => !pourEtudiant || piece.type !== TypePieceMemoire.PROCES_VERBAL)
      .map(({ fichier: { id: fichierId, ...fichier }, createdAt, ...piece }) => ({
        fichierId,
        ...piece,
        ...fichier,
        ajouteeLe: createdAt,
      })),
    historique: m.journal.map(({ createdAt, acteurId, ...etape }) => ({
      ...etape,
      date: createdAt,
      ...(!pourEtudiant && { acteurId }),
    })),
  };
}
