import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CategorieNotification, Prisma, RegistreCourrier, StatutCourrier } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../database/prisma/prisma.service';
import { DiffusionsService } from '../../notifications/diffusions/diffusions.service';
import type {
  DiffusionResponseDto,
  ListAccusesQueryDto,
  ListDiffusionsQueryDto,
  PaginatedAccusesResponseDto,
  PaginatedDiffusionsResponseDto,
} from '../../notifications/diffusions/dto/diffusions.dto';
import { CONFIG_COURRIER, type ConfigCourrier } from '../courrier.config';
import {
  ActeRecuDetailDto,
  ActeResumeDto,
  DiffuserActeDto,
  PaginatedActesRecusResponseDto,
  ReceptionActeDto,
} from './diffusion-actes.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/** Longueur maximale du titre d'une notification (B-07). */
const TITRE_MAX = 200;
/** Une diffusion à un rôle étudiant peut toucher plusieurs milliers de comptes. */
const OPTIONS_TX = { timeout: 30_000, maxWait: 5_000 };

const ACTE_SELECT = {
  id: true,
  registre: true,
  numero: true,
  rubrique: true,
  objet: true,
  dateCourrier: true,
  statut: true,
} satisfies Prisma.CourrierSelect;

const RECEPTION_SELECT = {
  id: true,
  diffusionId: true,
  entityId: true,
  createdAt: true,
  lueLe: true,
  accuseLe: true,
} satisfies Prisma.NotificationSelect;

/** Notifications reçues d'une diffusion d'acte (et non d'un autre module). */
function receptionsDe(utilisateurId: string, courrierId?: string): Prisma.NotificationWhereInput {
  return {
    destinataireId: utilisateurId,
    diffusionId: { not: null },
    diffusion: { entity: 'Courrier', ...(courrierId ? { entityId: courrierId } : {}) },
  };
}

/**
 * Diffusion des actes de la Direction générale (chantier C-02) : notes de
 * service, circulaires, ordres de mission… enregistrés au registre des actes
 * (C-01) sont diffusés numériquement aux services, avec accusé de prise de
 * connaissance, à la place de la transmission physique (entretien
 * Groupe 5B).
 *
 * Repose sur les diffusions ciblées (B-07) : une diffusion par envoi
 * (un rôle, un département ou une section), rattachée à l'acte
 * (`entity = Courrier`) ; un acte peut être diffusé plusieurs fois, à des
 * cibles différentes. Côté destinataire, « actes reçus » donne l'acte et
 * ses scans ; la lecture et l'accusé passent par `/notifications`.
 */
@Injectable()
export class DiffusionActesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly diffusions: DiffusionsService,
    @Inject(CONFIG_COURRIER) private readonly config: ConfigCourrier,
  ) {}

  // ── Secrétariat central ──────────────────────────────────────────────────

  async diffuser(courrierId: string, dto: DiffuserActeDto, user: Appelant): Promise<DiffusionResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      // Verrou de la ligne : une annulation concurrente attend la fin de la diffusion.
      const lignes = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Courrier" WHERE "id" = ${courrierId} FOR UPDATE`;
      if (lignes.length === 0) throw new NotFoundException('Courrier introuvable');
      const acte = await tx.courrier.findUniqueOrThrow({
        where: { id: courrierId },
        select: { ...ACTE_SELECT, _count: { select: { pieces: true } } },
      });
      if (acte.registre !== RegistreCourrier.ACTE) {
        throw new UnprocessableEntityException('Seuls les actes de la Direction générale se diffusent');
      }
      if (acte.statut === StatutCourrier.ANNULE) {
        throw new ConflictException('Acte annulé : diffusion impossible');
      }
      if (this.config.diffusionPieceObligatoire && acte._count.pieces === 0) {
        throw new UnprocessableEntityException('Joindre le scan de l’acte avant de le diffuser');
      }

      const diffusion = await this.diffusions.diffuser(
        tx,
        {
          cible: { type: dto.typeCible, ref: dto.cible, public: dto.publicCible },
          categorie: CategorieNotification.COURRIER,
          titre: this.titre(acte.numero, acte.objet),
          message: dto.message ?? acte.objet,
          lien: `/actes-recus/${courrierId}`,
          entity: 'Courrier',
          entityId: courrierId,
          requiertAccuse: true,
        },
        user.id,
      );
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Courrier',
        entityId: courrierId,
        actorId: user.id,
        details: {
          operation: 'diffusion',
          diffusionId: diffusion.id,
          typeCible: diffusion.typeCible,
          cibleRef: diffusion.cibleRef,
          destinataires: diffusion.compteurs.destinataires,
        },
      });
      return diffusion;
    }, OPTIONS_TX);
  }

  /** Diffusions d'un acte, tous émetteurs confondus, avec compteurs. */
  async lister(courrierId: string, query: ListDiffusionsQueryDto): Promise<PaginatedDiffusionsResponseDto> {
    await this.verifierExiste(courrierId);
    return this.diffusions.listerPourObjet('Courrier', courrierId, query);
  }

  /** Tableau des accusés d'une diffusion de l'acte (consultation journalisée). */
  async accuses(
    courrierId: string,
    diffusionId: string,
    query: ListAccusesQueryDto,
    user: Appelant,
  ): Promise<PaginatedAccusesResponseDto> {
    await this.verifierExiste(courrierId);
    return this.diffusions.accusesPourObjet('Courrier', courrierId, diffusionId, query, user.id);
  }

  // ── Destinataires ────────────────────────────────────────────────────────

  /** Actes reçus par l'utilisateur, du plus récent au plus ancien (une ligne par réception). */
  async actesRecus(query: PaginationDto, user: Appelant): Promise<PaginatedActesRecusResponseDto> {
    const where = receptionsDe(user.id);
    const { page, limit } = query;
    const [receptions, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        select: RECEPTION_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
    ]);
    const ids = [...new Set(receptions.map((r) => r.entityId as string))];
    const actes = await this.prisma.courrier.findMany({ where: { id: { in: ids } }, select: ACTE_SELECT });
    const parId = new Map(actes.map((a) => [a.id, this.versActe(a)]));
    return {
      data: receptions.map((r) => ({ ...this.versReception(r), acte: parId.get(r.entityId as string)! })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Acte reçu, ses scans et les réceptions de l'utilisateur ; 404 s'il ne l'a pas reçu. */
  async acteRecu(courrierId: string, user: Appelant): Promise<ActeRecuDetailDto> {
    const receptions = await this.prisma.notification.findMany({
      where: receptionsDe(user.id, courrierId),
      select: RECEPTION_SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    if (receptions.length === 0) throw new NotFoundException('Acte introuvable');
    const acte = await this.prisma.courrier.findUniqueOrThrow({
      where: { id: courrierId },
      select: {
        ...ACTE_SELECT,
        pieces: {
          select: {
            ajouteParId: true,
            createdAt: true,
            fichier: { select: { id: true, nomOriginal: true, typeMime: true, taille: true, sha256: true } },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    const { pieces, ...resume } = acte;
    return {
      acte: this.versActe(resume),
      pieces: pieces.map(({ fichier: { id: fichierId, ...fichier }, ajouteParId, createdAt }) => ({
        fichierId,
        ...fichier,
        ajouteParId,
        ajouteLe: createdAt,
      })),
      receptions: receptions.map((r) => this.versReception(r)),
    };
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private async verifierExiste(courrierId: string): Promise<void> {
    const courrier = await this.prisma.courrier.findUnique({
      where: { id: courrierId },
      select: { id: true },
    });
    if (!courrier) throw new NotFoundException('Courrier introuvable');
  }

  private titre(numero: string, objet: string): string {
    const titre = `${numero} — ${objet}`;
    return titre.length <= TITRE_MAX ? titre : `${titre.slice(0, TITRE_MAX - 1)}…`;
  }

  private versActe(a: Prisma.CourrierGetPayload<{ select: typeof ACTE_SELECT }>): ActeResumeDto {
    return { ...a, dateCourrier: a.dateCourrier ? a.dateCourrier.toISOString().slice(0, 10) : null };
  }

  private versReception(
    r: Prisma.NotificationGetPayload<{ select: typeof RECEPTION_SELECT }>,
  ): ReceptionActeDto {
    return {
      notificationId: r.id,
      diffusionId: r.diffusionId as string,
      recuLe: r.createdAt,
      lueLe: r.lueLe,
      accuseLe: r.accuseLe,
    };
  }
}
