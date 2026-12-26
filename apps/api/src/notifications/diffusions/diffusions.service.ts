import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  CategorieNotification,
  Diffusion,
  Prisma,
  PublicDiffusion,
  TypeCibleDiffusion,
} from '@prisma/client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import type { AuditEntity } from '../../common/audit/audit.types';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService, estLienRelatifValide } from '../notifications.service';
import type { NotificationWriteClient } from '../notifications.types';
import { CONFIG_DIFFUSIONS, type ConfigDiffusions } from './diffusions.config';
import {
  CompteursDiffusionDto,
  DiffusionResponseDto,
  EmettreDiffusionDto,
  ListAccusesQueryDto,
  ListCiblesQueryDto,
  ListDiffusionsQueryDto,
  PaginatedAccusesResponseDto,
  PaginatedCiblesResponseDto,
  PaginatedDiffusionsResponseDto,
} from './dto/diffusions.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/** Groupe visé par une diffusion. */
export interface CibleDiffusion {
  type: TypeCibleDiffusion;
  /** Nom du rôle, ou identifiant du département ou de la section. */
  ref: string;
  /** Obligatoire pour un département ou une section ; absent pour un rôle. */
  public?: PublicDiffusion;
}

/** Diffusion demandée par un module métier (API interne, ex. C-02). */
export interface DiffuserInput {
  cible: CibleDiffusion;
  categorie: CategorieNotification;
  titre: string;
  message: string;
  lien?: string;
  entity?: AuditEntity;
  entityId?: string;
  requiertAccuse: boolean;
}

const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Une diffusion à un rôle étudiant peut toucher plusieurs milliers de comptes. */
const OPTIONS_TX = { timeout: 30_000, maxWait: 5_000 };

const DIFFUSION_SELECT = {
  id: true,
  typeCible: true,
  cibleRef: true,
  cibleLibelle: true,
  publicCible: true,
  titre: true,
  message: true,
  lien: true,
  requiertAccuse: true,
  emetteurId: true,
  createdAt: true,
  nombreDestinataires: true,
} satisfies Prisma.DiffusionSelect;

type LigneDiffusion = Pick<Diffusion, keyof typeof DIFFUSION_SELECT>;

/**
 * Diffusions ciblées (chantier B-07) : une notification adressée à tout un
 * groupe — un rôle, un département ou une section — avec suivi des lectures
 * et des accusés de prise de connaissance. Repose sur le mécanisme unique de
 * notifications (REGLES § 6.5) : une notification par destinataire, rattachée
 * à la diffusion.
 *
 * Destinataires (HYPOTHÈSES de première version, figés à l'envoi, comptes
 * actifs seulement, émetteur exclu) :
 * - rôle : les comptes qui portent ce rôle ;
 * - département, public PERSONNEL : les fiches du personnel actives
 *   rattachées au département, et son directeur ; public ETUDIANTS : les
 *   étudiants dont l'inscription de l'année universitaire active (non
 *   abandonnée) est dans une classe d'une filière du département ou de
 *   l'une de ses sections ;
 * - section (active), public PERSONNEL : son chef de section ; public
 *   ETUDIANTS : les étudiants inscrits cette année dans une classe d'une
 *   filière de la section ;
 * - public TOUS : l'union des deux.
 */
@Injectable()
export class DiffusionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly perimetre: PerimetreService,
    @Inject(CONFIG_DIFFUSIONS) private readonly config: ConfigDiffusions,
  ) {}

  /** Rôles qui diffusent sans restriction de cible (configuration). */
  rolesEmetteurs(): readonly string[] {
    return this.config.rolesEmetteurs;
  }

  // ── API interne ──────────────────────────────────────────────────────────

  /**
   * Crée une diffusion et ses notifications. Comme `notifier`, un appelant
   * qui diffuse au sein de sa transaction métier passe son `tx` ; avec
   * `PrismaService`, le service ouvre sa propre transaction. Aucun contrôle
   * d'habilitation ici : il revient à l'appelant (route HTTP ou module).
   */
  async diffuser(
    client: NotificationWriteClient,
    input: DiffuserInput,
    emetteurId: string,
  ): Promise<DiffusionResponseDto> {
    if ('$transaction' in client) {
      return client.$transaction((tx) => this.ecrire(tx, input, emetteurId), OPTIONS_TX);
    }
    return this.ecrire(client, input, emetteurId);
  }

  private async ecrire(
    tx: Prisma.TransactionClient,
    input: DiffuserInput,
    emetteurId: string,
  ): Promise<DiffusionResponseDto> {
    const { libelle, destinataireIds } = await this.resoudre(tx, input.cible);
    const destinataires = destinataireIds.filter((id) => id !== emetteurId);
    if (destinataires.length === 0) {
      throw new UnprocessableEntityException('Aucun destinataire actif pour cette cible');
    }
    if (destinataires.length > this.config.destinatairesMax) {
      throw new UnprocessableEntityException(
        `Diffusion refusée : ${destinataires.length} destinataires, plafond ${this.config.destinatairesMax}`,
      );
    }

    const diffusion = await tx.diffusion.create({
      data: {
        emetteurId,
        categorie: input.categorie,
        titre: input.titre,
        message: input.message,
        lien: input.lien ?? null,
        entity: input.entity ?? null,
        entityId: input.entityId ?? null,
        requiertAccuse: input.requiertAccuse,
        typeCible: input.cible.type,
        cibleRef: input.cible.ref,
        cibleLibelle: libelle,
        publicCible: input.cible.public ?? null,
        nombreDestinataires: destinataires.length,
      },
      select: DIFFUSION_SELECT,
    });

    await this.notifications.notifier(
      tx,
      {
        destinataireIds: destinataires,
        categorie: input.categorie,
        titre: input.titre,
        message: input.message,
        lien: input.lien,
        entity: input.entity,
        entityId: input.entityId,
        requiertAccuse: input.requiertAccuse,
        diffusionId: diffusion.id,
      },
      emetteurId,
    );

    await this.audit.record(tx, {
      action: 'CREATE',
      entity: 'Diffusion',
      entityId: diffusion.id,
      actorId: emetteurId,
      details: {
        typeCible: diffusion.typeCible,
        cibleRef: diffusion.cibleRef,
        publicCible: diffusion.publicCible,
        categorie: input.categorie,
        nombreDestinataires: diffusion.nombreDestinataires,
        requiertAccuse: diffusion.requiertAccuse,
      },
    });

    return this.versDto(diffusion, { destinataires: diffusion.nombreDestinataires, lues: 0, accusees: 0 });
  }

  /** Libellé de la cible et comptes actifs qui la composent. */
  private async resoudre(
    tx: Prisma.TransactionClient,
    cible: CibleDiffusion,
  ): Promise<{ libelle: string; destinataireIds: string[] }> {
    if (cible.type === TypeCibleDiffusion.ROLE) {
      if (cible.public !== undefined) {
        throw new BadRequestException('publicCible ne s’applique pas à une diffusion à un rôle');
      }
      if (!FORME_ROLE.test(cible.ref)) throw new BadRequestException('Nom de rôle invalide');
      const role = await tx.role.findUnique({
        where: { nomRole: cible.ref },
        select: { id: true, nomRole: true },
      });
      if (!role) throw new NotFoundException('Rôle introuvable');
      const comptes = await tx.utilisateur.findMany({
        where: { estActif: true, roles: { some: { roleId: role.id } } },
        select: { id: true },
      });
      return { libelle: role.nomRole, destinataireIds: comptes.map((c) => c.id) };
    }

    if (cible.public === undefined) {
      throw new BadRequestException('publicCible est obligatoire pour un département ou une section');
    }
    if (!UUID.test(cible.ref))
      throw new BadRequestException('Identifiant de département ou de section invalide');
    const personnel = cible.public !== PublicDiffusion.ETUDIANTS;
    const etudiants = cible.public !== PublicDiffusion.PERSONNEL;
    const anneeActive = { estActive: true };

    if (cible.type === TypeCibleDiffusion.DEPARTEMENT) {
      const departement = await tx.departement.findUnique({
        where: { id: cible.ref },
        select: { nom: true },
      });
      if (!departement) throw new NotFoundException('Département introuvable');
      const ou: Prisma.UtilisateurWhereInput[] = [];
      if (personnel) {
        ou.push({
          personnel: {
            actif: true,
            OR: [{ departementId: cible.ref }, { departementDirige: { id: cible.ref } }],
          },
        });
      }
      if (etudiants) {
        ou.push({
          etudiant: {
            inscriptions: {
              some: {
                estActive: true,
                anneeUniversitaire: anneeActive,
                classe: {
                  filiere: { OR: [{ departementId: cible.ref }, { section: { departementId: cible.ref } }] },
                },
              },
            },
          },
        });
      }
      return { libelle: departement.nom, destinataireIds: await this.comptes(tx, ou) };
    }

    const section = await tx.sectionAcademique.findUnique({
      where: { id: cible.ref },
      select: { libelle: true, actif: true },
    });
    if (!section) throw new NotFoundException('Section introuvable');
    if (!section.actif) throw new UnprocessableEntityException('Section fermée : diffusion impossible');
    const ou: Prisma.UtilisateurWhereInput[] = [];
    if (personnel) {
      ou.push({ personnel: { actif: true, sectionsDirigees: { some: { id: cible.ref } } } });
    }
    if (etudiants) {
      ou.push({
        etudiant: {
          inscriptions: {
            some: {
              estActive: true,
              anneeUniversitaire: anneeActive,
              classe: { filiere: { sectionId: cible.ref } },
            },
          },
        },
      });
    }
    return { libelle: section.libelle, destinataireIds: await this.comptes(tx, ou) };
  }

  private async comptes(tx: Prisma.TransactionClient, ou: Prisma.UtilisateurWhereInput[]): Promise<string[]> {
    const lignes = await tx.utilisateur.findMany({
      where: { estActif: true, OR: ou },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    return lignes.map((l) => l.id);
  }

  // ── Routes HTTP ──────────────────────────────────────────────────────────

  /**
   * Diffusion émise depuis la route HTTP : catégorie ANNONCE, accusé demandé
   * par défaut. Les rôles émetteurs configurés visent n'importe quelle
   * cible ; les rôles à périmètre seulement un département ou une section de
   * leur périmètre (B-03), jamais un rôle.
   */
  async emettre(dto: EmettreDiffusionDto, user: Appelant): Promise<DiffusionResponseDto> {
    if (dto.lien !== undefined && !estLienRelatifValide(dto.lien)) {
      throw new BadRequestException(
        "Le lien doit être un chemin relatif de l'application web (commençant par « / »)",
      );
    }
    await this.verifierHabilitation(dto, user);

    return this.diffuser(
      this.prisma,
      {
        cible: { type: dto.typeCible, ref: dto.cible, public: dto.publicCible },
        categorie: CategorieNotification.ANNONCE,
        titre: dto.titre,
        message: dto.message,
        lien: dto.lien,
        requiertAccuse: dto.requiertAccuse ?? true,
      },
      user.id,
    );
  }

  private async verifierHabilitation(dto: EmettreDiffusionDto, user: Appelant): Promise<void> {
    const perimetre = await this.perimetre.pour(user, this.config.rolesEmetteurs);
    if (perimetre === null) return; // rôle émetteur sans restriction

    if (dto.typeCible === TypeCibleDiffusion.ROLE) {
      throw new ForbiddenException(
        'Diffusion à un rôle réservée aux rôles émetteurs : ' + this.config.rolesEmetteurs.join(', '),
      );
    }
    const autorises =
      dto.typeCible === TypeCibleDiffusion.DEPARTEMENT ? perimetre.departementIds : perimetre.sectionIds;
    if (!autorises.includes(dto.cible)) {
      throw new ForbiddenException('Cible hors de votre périmètre (département ou section)');
    }
  }

  /**
   * Cibles que l'utilisateur peut viser : mêmes limites que `emettre`. Les
   * sections fermées, refusées à l'envoi, ne sont pas proposées.
   */
  async cibles(query: ListCiblesQueryDto, user: Appelant): Promise<PaginatedCiblesResponseDto> {
    const { typeCible, page, limit } = query;
    const perimetre = await this.perimetre.pour(user, this.config.rolesEmetteurs);
    const pagination = { skip: (page - 1) * limit, take: limit };
    const reponse = (data: PaginatedCiblesResponseDto['data'], total: number) => ({
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });

    if (typeCible === TypeCibleDiffusion.ROLE) {
      if (perimetre !== null) return reponse([], 0);
      const [roles, total] = await Promise.all([
        this.prisma.role.findMany({ select: { nomRole: true }, orderBy: { nomRole: 'asc' }, ...pagination }),
        this.prisma.role.count(),
      ]);
      return reponse(
        roles.map((r) => ({ ref: r.nomRole, libelle: r.nomRole, departement: null })),
        total,
      );
    }

    if (typeCible === TypeCibleDiffusion.DEPARTEMENT) {
      const where: Prisma.DepartementWhereInput = perimetre ? { id: { in: [...perimetre.departementIds] } } : {};
      const [departements, total] = await Promise.all([
        this.prisma.departement.findMany({
          where,
          select: { id: true, nom: true },
          orderBy: [{ nom: 'asc' }, { id: 'asc' }],
          ...pagination,
        }),
        this.prisma.departement.count({ where }),
      ]);
      return reponse(
        departements.map((d) => ({ ref: d.id, libelle: d.nom, departement: null })),
        total,
      );
    }

    const where: Prisma.SectionAcademiqueWhereInput = {
      actif: true,
      ...(perimetre ? { id: { in: [...perimetre.sectionIds] } } : {}),
    };
    const [sections, total] = await Promise.all([
      this.prisma.sectionAcademique.findMany({
        where,
        select: { id: true, libelle: true, departement: { select: { nom: true } } },
        orderBy: [{ libelle: 'asc' }, { id: 'asc' }],
        ...pagination,
      }),
      this.prisma.sectionAcademique.count({ where }),
    ]);
    return reponse(
      sections.map((s) => ({ ref: s.id, libelle: s.libelle, departement: s.departement.nom })),
      total,
    );
  }

  /** Diffusions émises par l'utilisateur ; toutes pour ADMIN. */
  async lister(query: ListDiffusionsQueryDto, user: Appelant): Promise<PaginatedDiffusionsResponseDto> {
    return this.listerOu(user.roles.includes('ADMIN') ? {} : { emetteurId: user.id }, query);
  }

  /**
   * Diffusions rattachées à un objet métier (ex. un acte de la DG, C-02),
   * quel qu'en soit l'émetteur. Aucun contrôle d'habilitation ici : il
   * revient au module appelant, qui a vérifié l'accès à l'objet.
   */
  async listerPourObjet(
    entity: AuditEntity,
    entityId: string,
    query: ListDiffusionsQueryDto,
  ): Promise<PaginatedDiffusionsResponseDto> {
    return this.listerOu({ entity, entityId }, query);
  }

  private async listerOu(
    where: Prisma.DiffusionWhereInput,
    query: ListDiffusionsQueryDto,
  ): Promise<PaginatedDiffusionsResponseDto> {
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.diffusion.findMany({
        where,
        select: DIFFUSION_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.diffusion.count({ where }),
    ]);
    const compteurs = await this.compteurs(lignes);
    return {
      data: lignes.map((l) => this.versDto(l, compteurs.get(l.id) as CompteursDiffusionDto)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Détail et compteurs : émetteur ou ADMIN, sinon 404. */
  async detail(id: string, user: Appelant): Promise<DiffusionResponseDto> {
    const diffusion = await this.trouverLisible(id, user);
    const compteurs = await this.compteurs([diffusion]);
    return this.versDto(diffusion, compteurs.get(id) as CompteursDiffusionDto);
  }

  /** Tableau des accusés : un destinataire par ligne (consultation journalisée). */
  async accuses(
    id: string,
    query: ListAccusesQueryDto,
    user: Appelant,
  ): Promise<PaginatedAccusesResponseDto> {
    await this.trouverLisible(id, user);
    return this.tableauAccuses(id, query, user.id);
  }

  /**
   * Tableau des accusés d'une diffusion rattachée à un objet métier (C-02) :
   * 404 si la diffusion ne concerne pas cet objet. Contrôle d'habilitation à
   * la charge du module appelant, consultation journalisée.
   */
  async accusesPourObjet(
    entity: AuditEntity,
    entityId: string,
    id: string,
    query: ListAccusesQueryDto,
    actorId: string,
  ): Promise<PaginatedAccusesResponseDto> {
    const diffusion = await this.prisma.diffusion.findUnique({
      where: { id },
      select: { entity: true, entityId: true },
    });
    if (!diffusion || diffusion.entity !== entity || diffusion.entityId !== entityId) {
      throw new NotFoundException('Diffusion introuvable');
    }
    return this.tableauAccuses(id, query, actorId);
  }

  private async tableauAccuses(
    id: string,
    query: ListAccusesQueryDto,
    actorId: string,
  ): Promise<PaginatedAccusesResponseDto> {
    const filtres: Record<string, Prisma.NotificationWhereInput> = {
      ACCUSE: { accuseLe: { not: null } },
      NON_ACCUSE: { accuseLe: null },
      LU: { lueLe: { not: null } },
      NON_LU: { lueLe: null },
    };
    const where: Prisma.NotificationWhereInput = {
      diffusionId: id,
      ...(query.statut ? filtres[query.statut] : {}),
    };
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        select: {
          id: true,
          destinataireId: true,
          lueLe: true,
          accuseLe: true,
          destinataire: { select: { nom: true, prenom: true } },
        },
        orderBy: [{ destinataire: { nom: 'asc' } }, { destinataire: { prenom: 'asc' } }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
    ]);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'Diffusion',
      entityId: id,
      actorId,
      details: { objet: 'accuses', ...(query.statut ? { statut: query.statut } : {}) },
    });

    return {
      data: lignes.map((l) => ({
        notificationId: l.id,
        destinataireId: l.destinataireId,
        nom: l.destinataire.nom,
        prenom: l.destinataire.prenom,
        lueLe: l.lueLe,
        accuseLe: l.accuseLe,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  private async trouverLisible(id: string, user: Appelant): Promise<LigneDiffusion> {
    const diffusion = await this.prisma.diffusion.findUnique({ where: { id }, select: DIFFUSION_SELECT });
    if (!diffusion || (diffusion.emetteurId !== user.id && !user.roles.includes('ADMIN'))) {
      throw new NotFoundException('Diffusion introuvable');
    }
    return diffusion;
  }

  private async compteurs(diffusions: LigneDiffusion[]): Promise<Map<string, CompteursDiffusionDto>> {
    const ids = diffusions.map((d) => d.id);
    const [lues, accusees] = await Promise.all([
      this.prisma.notification.groupBy({
        by: ['diffusionId'],
        where: { diffusionId: { in: ids }, lueLe: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.notification.groupBy({
        by: ['diffusionId'],
        where: { diffusionId: { in: ids }, accuseLe: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const parId = (lignes: typeof lues) => new Map(lignes.map((l) => [l.diffusionId, l._count._all]));
    const l = parId(lues);
    const a = parId(accusees);
    return new Map(
      diffusions.map((d) => [
        d.id,
        { destinataires: d.nombreDestinataires, lues: l.get(d.id) ?? 0, accusees: a.get(d.id) ?? 0 },
      ]),
    );
  }

  private versDto(d: LigneDiffusion, compteurs: CompteursDiffusionDto): DiffusionResponseDto {
    const { nombreDestinataires: _n, ...reste } = d;
    return { ...reste, compteurs };
  }
}
