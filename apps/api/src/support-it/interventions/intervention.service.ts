import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, StatutRequete } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { assertCanViewRequete } from '../common/requete-access.helper';
import { DEMANDEUR_A_PREVENIR_SELECT, notifierDemandeur } from '../common/requete-notification.helper';
import type { PaginationMetaDto } from '../../common/dto/pagination.dto';
import { CreateInterventionDto } from './dto/create-intervention.dto';
import { InterventionResponseDto, PaginatedInterventionResponseDto } from './dto/intervention.response.dto';
import { ListInterventionQueryDto } from './dto/list-intervention-query.dto';

const INTERVENTION_SELECT = {
  id: true,
  requeteId: true,
  technicienId: true,
  date: true,
  compteRendu: true,
  createdAt: true,
  updatedAt: true,
  technicien: { select: { personnel: { select: { utilisateur: { select: { nom: true, prenom: true } } } } } },
} satisfies Prisma.InterventionSelect;

type InterventionRow = Prisma.InterventionGetPayload<{ select: typeof INTERVENTION_SELECT }>;

@Injectable()
export class InterventionService {
  private readonly logger = new Logger(InterventionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── Création ──────────────────────────────────────────────────────────────

  async create(
    requeteId: string,
    dto: CreateInterventionDto,
    utilisateurId: string,
  ): Promise<InterventionResponseDto> {
    const requete = await this.prisma.requete.findUnique({
      where: { id: requeteId },
      include: { demandeur: DEMANDEUR_A_PREVENIR_SELECT },
    });
    if (!requete) {
      throw new NotFoundException(`Requête introuvable (id: ${requeteId})`);
    }
    if (requete.statut === StatutRequete.CLOTUREE) {
      throw new ConflictException('Impossible d’intervenir sur une requête déjà clôturée.');
    }

    const technicien = await this.prisma.technicien.findFirst({
      where: { personnel: { userId: utilisateurId } },
    });
    if (!technicien) {
      throw new ForbiddenException("Aucun profil Technicien associé à ce compte.");
    }
    if (technicien.sousService !== requete.sousServiceCible) {
      throw new ForbiddenException(
        `Cette requête relève du sous-service ${requete.sousServiceCible}, pas de ${technicien.sousService}.`,
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      // Condition sur le statut : de deux premières interventions simultanées,
      // une seule fait la transition (et prévient le demandeur), et une requête
      // clôturée entre-temps n'est jamais rouverte.
      const priseEnCharge = await tx.requete.updateMany({
        where: { id: requeteId, statut: StatutRequete.OUVERTE },
        data: {
          statut: StatutRequete.EN_COURS,
          priseEnChargeParId: utilisateurId,
          priseEnChargeLe: new Date(),
          technicienId: technicien.id,
        },
      });
      if (priseEnCharge.count === 0) {
        const actuelle = await tx.requete.findUniqueOrThrow({
          where: { id: requeteId },
          select: { statut: true },
        });
        if (actuelle.statut === StatutRequete.CLOTUREE) {
          throw new ConflictException('Impossible d’intervenir sur une requête déjà clôturée.');
        }
        // Prise en charge sans technicien désigné : le premier qui intervient
        // la suit. Une désignation du responsable n'est jamais remplacée.
        await tx.requete.updateMany({
          where: { id: requeteId, technicienId: null },
          data: { technicienId: technicien.id },
        });
      }

      const intervention = await tx.intervention.create({
        data: { requeteId, technicienId: technicien.id, compteRendu: dto.compteRendu },
        select: INTERVENTION_SELECT,
      });

      // L'acteur est le compte authentifié du technicien, pas `technicien.id`
      // qui est son profil métier.
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Intervention',
        entityId: intervention.id,
        actorId: utilisateurId,
        details: {
          requeteId,
          technicienId: technicien.id,
          statutRequeteAvant: priseEnCharge.count > 0 ? StatutRequete.OUVERTE : StatutRequete.EN_COURS,
          statutRequeteApres: StatutRequete.EN_COURS,
        },
      });

      if (priseEnCharge.count > 0) {
        await notifierDemandeur(this.notifications, tx, requete, StatutRequete.EN_COURS, utilisateurId);
      }

      return intervention;
    });

    this.logger.log(`Intervention créée (requeteId: ${requeteId}, technicienId: ${technicien.id})`);
    return this.toDto(created);
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAllForRequete(
    requeteId: string,
    query: ListInterventionQueryDto,
    user: AuthenticatedUser,
  ): Promise<PaginatedInterventionResponseDto> {
    const requete = await this.prisma.requete.findUnique({ where: { id: requeteId } });
    if (!requete) {
      throw new NotFoundException(`Requête introuvable (id: ${requeteId})`);
    }

    await assertCanViewRequete(this.prisma, requete, user);

    const where = { requeteId };
    const [rows, total] = await Promise.all([
      this.prisma.intervention.findMany({
        where,
        select: INTERVENTION_SELECT,
        orderBy: { date: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.intervention.count({ where }),
    ]);

    const meta: PaginationMetaDto = {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
    return { data: rows.map(this.toDto), meta };
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private toDto(row: InterventionRow): InterventionResponseDto {
    return {
      id: row.id,
      requeteId: row.requeteId,
      technicienId: row.technicienId,
      technicienNom: row.technicien.personnel.utilisateur.nom,
      technicienPrenom: row.technicien.personnel.utilisateur.prenom,
      date: row.date,
      compteRendu: row.compteRendu,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
