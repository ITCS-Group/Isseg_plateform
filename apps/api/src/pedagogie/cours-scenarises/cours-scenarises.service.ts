import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CategorieNotification, Prisma, StatutValidation } from '@prisma/client';
import { detailsModification, metaPagination } from '../../academic/academic.helpers';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { ROLE_DECISION_COURS, ROLES_LECTURE_COURS_SANS_PERIMETRE } from './cours-scenarises.roles';
import type {
  CoursDetailResponseDto,
  CoursResponseDto,
  CreerCoursDto,
  DeciderCoursDto,
  DecisionCours,
  ListCoursQueryDto,
  ModifierCoursDto,
  PaginatedCoursResponseDto,
} from './dto/cours-scenarises.dto';

type Tx = Prisma.TransactionClient;
type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

const ENTITE = 'CoursScenarise';
const OPTIONS_TX = { timeout: 15_000, maxWait: 5_000 };

/** États où le contenu se modifie ; toute modification repart en validation. */
const MODIFIABLES: readonly StatutValidation[] = [StatutValidation.EN_ATTENTE, StatutValidation.A_REVISER];

const COURS_SELECT = {
  id: true,
  codeCours: true,
  titre: true,
  statutValidation: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  enseignantId: true,
  enseignant: {
    select: {
      personnel: {
        select: {
          userId: true,
          departementId: true,
          utilisateur: { select: { nom: true, prenom: true } },
        },
      },
    },
  },
  _count: { select: { classes: true } },
} satisfies Prisma.CoursScenariseSelect;

const NOM_SELECT = { select: { nom: true, prenom: true } } as const;

const DETAIL_SELECT = {
  ...COURS_SELECT,
  description: true,
  objectifsPedagogiques: true,
  validations: {
    select: {
      statut: true,
      commentaire: true,
      dateValidation: true,
      decideur: NOM_SELECT,
      responsable: { select: { personnel: { select: { utilisateur: NOM_SELECT } } } },
    },
    orderBy: [{ dateValidation: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.CoursScenariseSelect;

type CoursRow = Prisma.CoursScenariseGetPayload<{ select: typeof COURS_SELECT }>;
type DetailRow = Prisma.CoursScenariseGetPayload<{ select: typeof DETAIL_SELECT }>;

/** Ce que le compte peut atteindre, au titre de chacun de ses rôles. */
interface Portee {
  /** ADMIN et DGA Études : tous les cours en lecture. */
  tout: boolean;
  /** Fiche d'enseignant de l'appelant, s'il a le rôle ENSEIGNANT. */
  enseignantId: string | null;
  /** Départements dirigés, et leurs filières. */
  departementIds: string[];
  filiereIds: string[];
}

const SUITE_DECISION: Record<DecisionCours, string> = {
  APPROUVE: 'Cours approuvé',
  A_REVISER: 'Cours à réviser',
  REJETE: 'Cours rejeté',
};

/**
 * Cours et leur validation. Un cours est saisi en attente ; la DGA Études
 * l'approuve, le renvoie pour révision ou le rejette. Seul un cours approuvé se
 * rattache à une classe (`CoursClasseService`).
 *
 * Garanties :
 * - un cours approuvé ou rejeté ne se modifie plus : son intitulé et son code
 *   figurent sur des notes et des relevés ;
 * - le titulaire ne décide jamais de son propre cours ;
 * - la décision porte sur la version lue (409 si le contenu a changé) ;
 * - hors de portée du compte : 404 ; chaque écriture est journalisée.
 */
@Injectable()
export class CoursScenarisesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly perimetres: PerimetreService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async lister(query: ListCoursQueryDto, user: Appelant): Promise<PaginatedCoursResponseDto> {
    const { page, limit } = query;
    const q = query.q?.trim();
    const where: Prisma.CoursScenariseWhereInput = {
      statutValidation: query.statut,
      enseignantId: query.enseignantId,
      ...(q && {
        OR: [
          { codeCours: { contains: q, mode: 'insensitive' } },
          { titre: { contains: q, mode: 'insensitive' } },
        ],
      }),
      AND: [visibles(await this.portee(user))],
    };
    const [rows, total] = await Promise.all([
      this.prisma.coursScenarise.findMany({
        where,
        select: COURS_SELECT,
        orderBy: [{ codeCours: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.coursScenarise.count({ where }),
    ]);
    return { data: rows.map(versResponse), meta: metaPagination(total, page, limit) };
  }

  async detail(id: string, user: Appelant): Promise<CoursDetailResponseDto> {
    const portee = await this.portee(user);
    return versDetail(await this.visible(id, portee), user, portee);
  }

  // ── Écriture ──────────────────────────────────────────────────────────────

  async creer(dto: CreerCoursDto, user: Appelant): Promise<CoursDetailResponseDto> {
    const portee = await this.portee(user);
    const enseignantId = dto.enseignantId ?? portee.enseignantId;
    if (!enseignantId) {
      throw new UnprocessableEntityException(
        user.roles.includes('ENSEIGNANT')
          ? 'Votre compte n’a pas de fiche d’enseignant : les ressources humaines doivent la créer.'
          : 'enseignantId : indiquez le titulaire du cours.',
      );
    }
    await this.controlerTitulaire(enseignantId, user, portee);

    const contenu = { ...contenuDe(dto), enseignantId };
    const cree = await this.prisma
      .$transaction(async (tx) => {
        const cours = await tx.coursScenarise.create({ data: contenu, select: DETAIL_SELECT });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: ENTITE,
          entityId: cours.id,
          actorId: user.id,
          details: { codeCours: cours.codeCours, titre: cours.titre, enseignantId },
        });
        await this.prevenirDecideurs(tx, cours, user.id, 'Cours à valider');
        return cours;
      }, OPTIONS_TX)
      .catch((erreur) => traduireCodePris(erreur, dto.codeCours));
    return versDetail(cree, user, portee);
  }

  async modifier(id: string, dto: ModifierCoursDto, user: Appelant): Promise<CoursDetailResponseDto> {
    const portee = await this.portee(user);
    const avant = await this.visible(id, portee);
    if (!peutSaisir(avant, user, portee)) {
      throw new ForbiddenException('Seuls le titulaire, son chef de département et la DGA Études modifient ce cours');
    }
    controlerEtat(avant, dto.version, MODIFIABLES);
    const enseignantId = dto.enseignantId ?? avant.enseignantId;
    if (enseignantId !== avant.enseignantId) await this.controlerTitulaire(enseignantId, user, portee);

    const contenu = { ...contenuDe(dto), enseignantId };
    const modifie = await this.prisma
      .$transaction(async (tx) => {
        await this.avancer(tx, avant, { ...contenu, statutValidation: StatutValidation.EN_ATTENTE });
        const cours = await tx.coursScenarise.findUniqueOrThrow({ where: { id }, select: DETAIL_SELECT });
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: ENTITE,
          entityId: id,
          actorId: user.id,
          details: { operation: 'MODIFICATION', ...detailsModification(avant, contenu) },
        });
        // Un cours encore en attente est déjà signalé aux décideurs.
        if (avant.statutValidation === StatutValidation.A_REVISER) {
          await this.prevenirDecideurs(tx, cours, user.id, 'Cours révisé, à valider');
        }
        return cours;
      }, OPTIONS_TX)
      .catch((erreur) => traduireCodePris(erreur, dto.codeCours));
    return versDetail(modifie, user, portee);
  }

  async decider(id: string, dto: DeciderCoursDto, user: Appelant): Promise<CoursDetailResponseDto> {
    const portee = await this.portee(user);
    const avant = await this.visible(id, portee);
    if (estTitulaire(avant, user)) {
      throw new ForbiddenException('Le titulaire d’un cours ne décide pas de sa validation');
    }
    controlerEtat(avant, dto.version, [StatutValidation.EN_ATTENTE]);
    const motif = dto.motif ?? null;

    const decide = await this.prisma.$transaction(async (tx) => {
      await this.avancer(tx, avant, { statutValidation: dto.decision });
      await tx.validationCours.create({
        data: { coursId: id, decideurId: user.id, statut: dto.decision, commentaire: motif },
      });
      const cours = await tx.coursScenarise.findUniqueOrThrow({ where: { id }, select: DETAIL_SELECT });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE,
        entityId: id,
        actorId: user.id,
        details: { operation: 'DECISION', decision: dto.decision, motif },
      });
      await this.notifications.notifier(
        tx,
        {
          destinataireIds: [avant.enseignant.personnel.userId],
          categorie: CategorieNotification.SYSTEME,
          titre: SUITE_DECISION[dto.decision],
          message: `${avant.titre} (${avant.codeCours})${motif ? ` — ${motif}` : ''}`,
          lien: `/enseignant/mes-cours/${id}`,
          entity: ENTITE,
          entityId: id,
        },
        user.id,
      );
      return cours;
    }, OPTIONS_TX);
    return versDetail(decide, user, portee);
  }

  // ── Interne ───────────────────────────────────────────────────────────────

  private async portee(user: Appelant): Promise<Portee> {
    const chef = user.roles.includes('CHEF_DEPARTEMENT');
    const [enseignant, perimetre] = await Promise.all([
      user.roles.includes('ENSEIGNANT')
        ? this.prisma.enseignant.findFirst({ where: { personnel: { userId: user.id } }, select: { id: true } })
        : null,
      // Au seul titre de chef : un autre rôle à périmètre n'ouvre pas les cours.
      chef ? this.perimetres.pour({ id: user.id, roles: ['CHEF_DEPARTEMENT'] }, []) : null,
    ]);
    return {
      tout: ROLES_LECTURE_COURS_SANS_PERIMETRE.some((role) => user.roles.includes(role)),
      enseignantId: enseignant?.id ?? null,
      departementIds: perimetre?.departementIds ?? [],
      filiereIds: perimetre?.filiereIds ?? [],
    };
  }

  private async visible(id: string, portee: Portee): Promise<DetailRow> {
    const cours = await this.prisma.coursScenarise.findFirst({
      where: { id, AND: [visibles(portee)] },
      select: DETAIL_SELECT,
    });
    if (!cours) throw new NotFoundException('Cours introuvable');
    return cours;
  }

  /** Titulaire en activité, et à la portée de qui saisit : soi-même, son département, ou tous (DGA Études). */
  private async controlerTitulaire(enseignantId: string, user: Appelant, portee: Portee): Promise<void> {
    const enseignant = await this.prisma.enseignant.findUnique({
      where: { id: enseignantId },
      select: { personnel: { select: { actif: true, departementId: true } } },
    });
    const departementId = enseignant?.personnel.departementId;
    const permis =
      user.roles.includes('DGA_ETUDES') ||
      enseignantId === portee.enseignantId ||
      (!!departementId && portee.departementIds.includes(departementId));
    if (!enseignant || !permis) {
      throw new NotFoundException('Enseignant introuvable, ou hors de votre département');
    }
    if (!enseignant.personnel.actif) {
      throw new UnprocessableEntityException('Cet enseignant n’est plus en activité');
    }
  }

  /** Écrit si le cours est toujours celui qui a été lu : deux actions simultanées, une seule passe. */
  private async avancer(
    tx: Tx,
    avant: DetailRow,
    data: Prisma.CoursScenariseUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.coursScenarise.updateMany({
      where: { id: avant.id, version: avant.version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 0) throw new ConflictException(MODIFIE_ENTRE_TEMPS);
  }

  private async prevenirDecideurs(tx: Tx, cours: DetailRow, acteurId: string, titre: string): Promise<void> {
    const decideurs = await tx.utilisateur.findMany({
      where: {
        estActif: true,
        roles: { some: { role: { nomRole: ROLE_DECISION_COURS } } },
        // Le titulaire ne peut pas décider ; l'auteur de la saisie le sait déjà.
        id: { notIn: [acteurId, cours.enseignant.personnel.userId] },
      },
      select: { id: true },
    });
    if (decideurs.length === 0) return;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: decideurs.map((d) => d.id),
        categorie: CategorieNotification.SYSTEME,
        titre,
        message: `${cours.titre} (${cours.codeCours})`,
        lien: `/pedagogie/cours/${cours.id}`,
        entity: ENTITE,
        entityId: cours.id,
      },
      acteurId,
    );
  }
}

const MODIFIE_ENTRE_TEMPS = 'Le cours a été modifié entre-temps : relisez-le puis recommencez.';

const ETATS: Record<StatutValidation, string> = {
  EN_ATTENTE: 'en attente de validation',
  APPROUVE: 'approuvé',
  REJETE: 'rejeté',
  A_REVISER: 'à réviser par son titulaire',
};

function visibles(portee: Portee): Prisma.CoursScenariseWhereInput {
  if (portee.tout) return {};
  const { enseignantId, departementIds, filiereIds } = portee;
  // Listes vides : aucune ligne, jamais « tout ».
  return {
    OR: [
      { enseignantId: { in: enseignantId ? [enseignantId] : [] } },
      { enseignant: { personnel: { departementId: { in: departementIds } } } },
      { classes: { some: { classe: { filiereId: { in: filiereIds } } } } },
    ],
  };
}

function estTitulaire(cours: CoursRow, user: Appelant): boolean {
  return cours.enseignant.personnel.userId === user.id;
}

/** Un chef de département lit un cours donné à ses classes par un autre département, sans le modifier. */
function peutSaisir(cours: CoursRow, user: Appelant, portee: Portee): boolean {
  const { departementId } = cours.enseignant.personnel;
  return (
    user.roles.includes('DGA_ETUDES') ||
    cours.enseignantId === portee.enseignantId ||
    (!!departementId && portee.departementIds.includes(departementId))
  );
}

function controlerEtat(cours: CoursRow, version: number, etats: readonly StatutValidation[]): void {
  if (cours.version !== version) throw new ConflictException(MODIFIE_ENTRE_TEMPS);
  if (!etats.includes(cours.statutValidation)) {
    throw new ConflictException(`Action impossible : ce cours est ${ETATS[cours.statutValidation]}.`);
  }
}

function contenuDe(dto: CreerCoursDto) {
  return {
    codeCours: dto.codeCours,
    titre: dto.titre,
    description: dto.description,
    objectifsPedagogiques: dto.objectifsPedagogiques,
  };
}

function traduireCodePris(erreur: unknown, codeCours: string): never {
  if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
    throw new ConflictException(`Le code « ${codeCours} » est déjà celui d’un autre cours`);
  }
  throw erreur;
}

function versResponse(c: CoursRow): CoursResponseDto {
  const { nom, prenom } = c.enseignant.personnel.utilisateur;
  return {
    id: c.id,
    codeCours: c.codeCours,
    titre: c.titre,
    statutValidation: c.statutValidation,
    version: c.version,
    enseignant: { id: c.enseignantId, nom, prenom },
    nombreClasses: c._count.classes,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

function versDetail(c: DetailRow, user: Appelant, portee: Portee): CoursDetailResponseDto {
  return {
    ...versResponse(c),
    description: c.description,
    objectifsPedagogiques: c.objectifsPedagogiques,
    decisions: c.validations.map((v) => {
      // Le CHECK de la table garantit l'un des deux auteurs.
      const auteur = v.decideur ?? v.responsable?.personnel.utilisateur;
      return {
        decision: v.statut,
        motif: v.commentaire,
        dateDecision: v.dateValidation,
        decideurNom: auteur?.nom ?? '',
        decideurPrenom: auteur?.prenom ?? '',
      };
    }),
    modifiable: MODIFIABLES.includes(c.statutValidation) && peutSaisir(c, user, portee),
    decidable:
      c.statutValidation === StatutValidation.EN_ATTENTE &&
      user.roles.includes(ROLE_DECISION_COURS) &&
      !estTitulaire(c, user),
  };
}
