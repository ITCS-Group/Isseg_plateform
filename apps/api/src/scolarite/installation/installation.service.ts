import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CategorieNotification, Prisma, StatutInstallation, TypeCibleDiffusion } from '@prisma/client';
import { PerimetreService, ROLES_A_PERIMETRE } from '../../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { DiffusionsService } from '../../notifications/diffusions/diffusions.service';
import { CONFIG_INSTALLATION, type ConfigInstallation } from './installation.config';
import {
  AlerteEcartDto,
  AlerteEcartResponseDto,
  AnnulerInstallationDto,
  EcartsQueryDto,
  EcartsResponseDto,
  EffectifsDto,
  EtablirInstallationDto,
  InstallationDto,
  ListInstallationsQueryDto,
  PaginatedInstallationsResponseDto,
} from './dto/installation.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

const INSTALLATION_SELECT = {
  id: true,
  inscriptionId: true,
  dateInstallation: true,
  observations: true,
  statut: true,
  etablieParId: true,
  motifAnnulation: true,
  annuleeLe: true,
  version: true,
  updatedAt: true,
} satisfies Prisma.InstallationEtudiantSelect;

type LigneInstallation = Prisma.InstallationEtudiantGetPayload<{ select: typeof INSTALLATION_SELECT }>;

const MESSAGE_VERSION = 'L’installation a été modifiée entre-temps : relire puis recommencer';
const TITRE_MAX = 200;
/** Une alerte notifie tous les comptes des rôles destinataires. */
const OPTIONS_TX = { timeout: 30_000, maxWait: 5_000 };

function aujourdhui(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Date AAAA-MM-JJ → minuit UTC (colonne `date`, Conakry à UTC+0). */
function versDate(valeur: string): Date {
  return new Date(`${valeur}T00:00:00.000Z`);
}

/**
 * Installation des étudiants en section et écarts d'effectifs (chantier S-04).
 *
 * - **Fiche d'installation** : le chef de section constate qu'un étudiant
 *   inscrit (inscription active de l'année active, créée à la validation du
 *   dossier) s'est présenté en section. Une installation par inscription ;
 *   une erreur s'annule avec motif (ligne conservée), puis l'étudiant peut
 *   être réinstallé.
 * - **Écart** : par classe, inscriptions actives de l'année moins
 *   installations, avec totaux ; la liste nominative des non-installés est
 *   le filtre `NON_INSTALLE` des fiches.
 * - **Alerte** : signalement d'un écart de section aux rôles destinataires
 *   configurés (Scolarité par défaut), par diffusion ciblée avec accusé (B-07).
 *
 * Périmètres (B-03) : les rôles à périmètre n'agissent et ne lisent que dans
 * leurs sections ou leur département ; les autres rôles configurés, partout.
 */
@Injectable()
export class InstallationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly perimetre: PerimetreService,
    private readonly diffusions: DiffusionsService,
    @Inject(CONFIG_INSTALLATION) private readonly config: ConfigInstallation,
  ) {}

  rolesSaisie(): readonly string[] {
    return this.config.rolesSaisie;
  }

  /** Lecture : rôles de saisie, rôles de lecture et rôles à périmètre. */
  rolesLecture(): readonly string[] {
    return [...new Set([...this.config.rolesSaisie, ...this.config.rolesLecture, ...ROLES_A_PERIMETRE])];
  }

  /** Rôles de saisie qui ne sont pas limités à un périmètre. */
  private saisieSansRestriction(): string[] {
    return this.config.rolesSaisie.filter((role) => !(ROLES_A_PERIMETRE as readonly string[]).includes(role));
  }

  // ── Fiches d'installation ────────────────────────────────────────────────

  async lister(query: ListInstallationsQueryDto, user: Appelant): Promise<PaginatedInstallationsResponseDto> {
    const annee = await this.anneeCible(query.anneeId);
    const filiere = await this.filtreFilieresLecture(user);
    const where: Prisma.InscriptionWhereInput = {
      anneeId: annee.id,
      estActive: true,
      ...(query.classeId ? { classeId: query.classeId } : {}),
      classe: {
        filiere: { ...filiere, ...(query.sectionId ? { sectionId: query.sectionId } : {}) },
      },
      ...(query.statut === 'INSTALLE'
        ? { installation: { is: { statut: StatutInstallation.INSTALLE } } }
        : {}),
      ...(query.statut === 'NON_INSTALLE'
        ? {
            OR: [
              { installation: { is: null } },
              { installation: { is: { statut: StatutInstallation.ANNULEE } } },
            ],
          }
        : {}),
      ...(query.q
        ? {
            etudiant: {
              OR: [
                { matriculeUnique: { contains: query.q, mode: 'insensitive' as const } },
                { utilisateur: { nom: { contains: query.q, mode: 'insensitive' as const } } },
                { utilisateur: { prenom: { contains: query.q, mode: 'insensitive' as const } } },
              ],
            },
          }
        : {}),
    };
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.inscription.findMany({
        where,
        select: {
          id: true,
          etudiantId: true,
          classe: { select: { id: true, codeClasse: true, libelle: true } },
          etudiant: {
            select: { matriculeUnique: true, utilisateur: { select: { nom: true, prenom: true } } },
          },
          installation: { select: INSTALLATION_SELECT },
        },
        orderBy: [
          { etudiant: { utilisateur: { nom: 'asc' } } },
          { etudiant: { utilisateur: { prenom: 'asc' } } },
          { id: 'asc' },
        ],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.inscription.count({ where }),
    ]);
    return {
      data: lignes.map((l) => ({
        inscriptionId: l.id,
        etudiantId: l.etudiantId,
        nom: l.etudiant.utilisateur.nom,
        prenom: l.etudiant.utilisateur.prenom,
        matricule: l.etudiant.matriculeUnique,
        classe: l.classe,
        installation: l.installation ? this.versDto(l.installation) : null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Établit la fiche d'installation d'une inscription : inscription active de
   * l'année active, dans une section de l'appelant (rôle à périmètre). Une
   * installation annulée est rétablie (réinstallation) ; une installation en
   * vigueur refuse un second enregistrement (409).
   */
  async etablir(dto: EtablirInstallationDto, user: Appelant): Promise<InstallationDto> {
    const date = dto.dateInstallation ?? aujourdhui();
    if (date > aujourdhui()) {
      throw new BadRequestException('La date d’installation ne peut pas être dans le futur');
    }
    const sections = await this.sectionsSaisie(user);

    const resultat = await this.prisma.$transaction(async (tx) => {
      const inscription = await tx.inscription.findUnique({
        where: { id: dto.inscriptionId },
        select: {
          estActive: true,
          anneeUniversitaire: { select: { estActive: true } },
          classe: { select: { filiere: { select: { sectionId: true } } } },
          installation: { select: { id: true, statut: true, version: true } },
        },
      });
      if (!inscription) throw new NotFoundException('Inscription introuvable');
      this.verifierSection(sections, inscription.classe.filiere.sectionId);
      if (!inscription.anneeUniversitaire.estActive) {
        throw new UnprocessableEntityException(
          'L’installation se constate pour l’année universitaire active',
        );
      }
      if (!inscription.estActive) {
        throw new ConflictException('Inscription inactive (abandon constaté) : installation impossible');
      }

      const existante = inscription.installation;
      if (existante?.statut === StatutInstallation.INSTALLE) {
        throw new ConflictException('Étudiant déjà installé pour cette inscription');
      }
      const donnees = {
        dateInstallation: versDate(date),
        observations: dto.observations ?? null,
        etablieParId: user.id,
      };
      let installation: LigneInstallation;
      if (existante) {
        const { count } = await tx.installationEtudiant.updateMany({
          where: { id: existante.id, version: existante.version, statut: StatutInstallation.ANNULEE },
          data: {
            ...donnees,
            statut: StatutInstallation.INSTALLE,
            motifAnnulation: null,
            annuleeLe: null,
            annuleeParId: null,
            version: { increment: 1 },
          },
        });
        if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
        installation = await tx.installationEtudiant.findUniqueOrThrow({
          where: { id: existante.id },
          select: INSTALLATION_SELECT,
        });
      } else {
        installation = await tx.installationEtudiant.create({
          data: { ...donnees, inscriptionId: dto.inscriptionId },
          select: INSTALLATION_SELECT,
        });
      }
      await this.audit.record(tx, {
        action: existante ? 'UPDATE' : 'CREATE',
        entity: 'InstallationEtudiant',
        entityId: installation.id,
        actorId: user.id,
        details: {
          operation: existante ? 'reinstallation' : 'installation',
          inscriptionId: dto.inscriptionId,
          dateInstallation: date,
        },
      });
      return installation;
    });
    return this.versDto(resultat);
  }

  /** Annule une installation saisie par erreur (motif obligatoire, verrou optimiste). */
  async annuler(id: string, dto: AnnulerInstallationDto, user: Appelant): Promise<InstallationDto> {
    const sections = await this.sectionsSaisie(user);
    const resultat = await this.prisma.$transaction(async (tx) => {
      const installation = await tx.installationEtudiant.findUnique({
        where: { id },
        select: {
          statut: true,
          version: true,
          inscription: { select: { classe: { select: { filiere: { select: { sectionId: true } } } } } },
        },
      });
      if (!installation) throw new NotFoundException('Installation introuvable');
      this.verifierSection(sections, installation.inscription.classe.filiere.sectionId);
      if (installation.statut === StatutInstallation.ANNULEE) {
        throw new ConflictException('Installation déjà annulée');
      }
      if (installation.version !== dto.version) throw new ConflictException(MESSAGE_VERSION);
      const { count } = await tx.installationEtudiant.updateMany({
        where: { id, version: dto.version, statut: StatutInstallation.INSTALLE },
        data: {
          statut: StatutInstallation.ANNULEE,
          motifAnnulation: dto.motif,
          annuleeLe: new Date(),
          annuleeParId: user.id,
          version: { increment: 1 },
        },
      });
      if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'InstallationEtudiant',
        entityId: id,
        actorId: user.id,
        details: { operation: 'annulation', statut: StatutInstallation.ANNULEE },
      });
      return tx.installationEtudiant.findUniqueOrThrow({ where: { id }, select: INSTALLATION_SELECT });
    });
    return this.versDto(resultat);
  }

  // ── Écarts d'effectifs ───────────────────────────────────────────────────

  /**
   * Écart par classe (inscriptions actives de l'année − installations en
   * vigueur), paginé par classe, avec les totaux du périmètre filtré. Seules
   * les classes ayant au moins une inscription active dans l'année figurent.
   */
  async ecarts(query: EcartsQueryDto, user: Appelant): Promise<EcartsResponseDto> {
    const annee = await this.anneeCible(query.anneeId);
    const filiere: Prisma.FiliereWhereInput = {
      ...(await this.filtreFilieresLecture(user)),
      ...(query.sectionId ? { sectionId: query.sectionId } : {}),
      ...(query.departementId
        ? {
            OR: [{ departementId: query.departementId }, { section: { departementId: query.departementId } }],
          }
        : {}),
    };
    const where: Prisma.ClasseWhereInput = {
      filiere,
      inscriptions: { some: { anneeId: annee.id, estActive: true } },
    };
    const { page, limit } = query;
    const [classes, toutes] = await Promise.all([
      this.prisma.classe.findMany({
        where,
        select: {
          id: true,
          codeClasse: true,
          libelle: true,
          filiere: { select: { id: true, code: true, section: { select: { id: true, libelle: true } } } },
        },
        orderBy: [{ codeClasse: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.classe.findMany({ where, select: { id: true } }),
    ]);
    const effectifs = await this.effectifsParClasse(
      annee.id,
      toutes.map((c) => c.id),
    );
    const totaux = [...effectifs.values()].reduce(
      (acc, e) => ({
        inscrits: acc.inscrits + e.inscrits,
        installes: acc.installes + e.installes,
        ecart: acc.ecart + e.ecart,
      }),
      { inscrits: 0, installes: 0, ecart: 0 },
    );
    return {
      annee,
      totaux,
      data: classes.map(({ filiere: f, ...classe }) => ({
        classe,
        filiere: { id: f.id, code: f.code },
        section: f.section,
        ...(effectifs.get(classe.id) ?? { inscrits: 0, installes: 0, ecart: 0 }),
      })),
      meta: { total: toutes.length, page, limit, totalPages: Math.ceil(toutes.length / limit) },
    };
  }

  /**
   * Signale l'écart d'une section aux rôles destinataires configurés : une
   * diffusion par rôle (B-07), accusé demandé, dans une seule transaction.
   * Refusé (422) s'il n'y a aucun écart.
   */
  async alerter(dto: AlerteEcartDto, user: Appelant): Promise<AlerteEcartResponseDto> {
    const section = await this.prisma.sectionAcademique.findUnique({
      where: { id: dto.sectionId },
      select: { id: true, libelle: true },
    });
    if (!section) throw new NotFoundException('Section introuvable');
    const perimetre = await this.perimetre.pour(user, [
      ...this.config.rolesLecture,
      ...this.saisieSansRestriction(),
    ]);
    if (perimetre !== null && !perimetre.sectionIds.includes(section.id)) {
      throw new ForbiddenException('Section hors de votre périmètre');
    }
    const annee = await this.anneeCible(dto.anneeId);
    const classes = await this.prisma.classe.findMany({
      where: { filiere: { sectionId: section.id } },
      select: { id: true },
    });
    const effectifs = [
      ...(
        await this.effectifsParClasse(
          annee.id,
          classes.map((c) => c.id),
        )
      ).values(),
    ].reduce(
      (acc, e) => ({
        inscrits: acc.inscrits + e.inscrits,
        installes: acc.installes + e.installes,
        ecart: acc.ecart + e.ecart,
      }),
      { inscrits: 0, installes: 0, ecart: 0 },
    );
    if (effectifs.ecart <= 0) {
      throw new UnprocessableEntityException('Aucun écart à signaler pour cette section');
    }

    const titre = `Écart d’installation — ${section.libelle}`.slice(0, TITRE_MAX);
    const message =
      `${annee.libelle} : ${effectifs.inscrits} inscrits, ${effectifs.installes} installés, ` +
      `${effectifs.ecart} non installés.` +
      (dto.message ? `\n${dto.message}` : '');
    const diffusions = await this.prisma.$transaction(async (tx) => {
      const resultats = [];
      for (const role of this.config.rolesAlerte) {
        resultats.push(
          await this.diffusions.diffuser(
            tx,
            {
              cible: { type: TypeCibleDiffusion.ROLE, ref: role },
              categorie: CategorieNotification.INSCRIPTION,
              titre,
              message,
              lien: `/installations?sectionId=${section.id}&statut=NON_INSTALLE`,
              entity: 'SectionAcademique',
              entityId: section.id,
              requiertAccuse: true,
            },
            user.id,
          ),
        );
      }
      return resultats;
    }, OPTIONS_TX);
    return { ...effectifs, diffusions };
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private async effectifsParClasse(anneeId: string, classeIds: string[]): Promise<Map<string, EffectifsDto>> {
    if (classeIds.length === 0) return new Map();
    const lignes = await this.prisma.$queryRaw<
      Array<{ classeId: string; inscrits: number; installes: number }>
    >`
      SELECT i."classeId" AS "classeId",
             COUNT(*)::int AS "inscrits",
             (COUNT(ie."id") FILTER (WHERE ie."statut" = 'INSTALLE'))::int AS "installes"
      FROM "Inscription" i
      LEFT JOIN "InstallationEtudiant" ie ON ie."inscriptionId" = i."id"
      WHERE i."anneeId" = ${anneeId} AND i."estActive" = true AND i."classeId" IN (${Prisma.join(classeIds)})
      GROUP BY i."classeId"`;
    return new Map(
      lignes.map((l) => [
        l.classeId,
        {
          inscrits: Number(l.inscrits),
          installes: Number(l.installes),
          ecart: Number(l.inscrits) - Number(l.installes),
        },
      ]),
    );
  }

  private async anneeCible(anneeId?: string): Promise<{ id: string; libelle: string }> {
    const annee = anneeId
      ? await this.prisma.anneeUniversitaire.findUnique({
          where: { id: anneeId },
          select: { id: true, libelle: true },
        })
      : await this.prisma.anneeUniversitaire.findFirst({
          where: { estActive: true },
          select: { id: true, libelle: true },
        });
    if (!annee) {
      if (anneeId) throw new NotFoundException('Année universitaire introuvable');
      throw new UnprocessableEntityException('Aucune année universitaire active');
    }
    return annee;
  }

  /** Filtre des filières lisibles : tout pour les rôles sans restriction, sinon le périmètre. */
  private async filtreFilieresLecture(user: Appelant): Promise<Prisma.FiliereWhereInput> {
    const perimetre = await this.perimetre.pour(user, [
      ...this.config.rolesLecture,
      ...this.saisieSansRestriction(),
    ]);
    return perimetre === null ? {} : { id: { in: perimetre.filiereIds } };
  }

  /** Sections où l'appelant peut saisir : `null` = toutes. */
  private async sectionsSaisie(user: Appelant): Promise<string[] | null> {
    const perimetre = await this.perimetre.pour(user, this.saisieSansRestriction());
    return perimetre === null ? null : perimetre.sectionIds;
  }

  private verifierSection(sections: string[] | null, sectionId: string | null): void {
    if (sections === null) return;
    if (sectionId === null || !sections.includes(sectionId)) {
      throw new ForbiddenException('Inscription hors de vos sections');
    }
  }

  private versDto(l: LigneInstallation): InstallationDto {
    return { ...l, dateInstallation: l.dateInstallation.toISOString().slice(0, 10) };
  }
}
