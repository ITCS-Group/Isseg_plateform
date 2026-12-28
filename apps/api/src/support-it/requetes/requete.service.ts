import { ConflictException, Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { Prisma, StatutRequete } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import {
  assertCanHandleRequete,
  assertCanViewRequete,
  buildRequeteScopeFilter,
} from '../common/requete-access.helper';
import { NATURE_SOUS_SERVICE_MAP } from '../common/nature-sous-service.mapping';
import { notifierDemandeur } from '../common/requete-notification.helper';
import type { PaginationMetaDto } from '../../common/dto/pagination.dto';
import { CreateRequeteDto } from './dto/create-requete.dto';
import { ListRequeteQueryDto } from './dto/list-requete-query.dto';
import { PaginatedRequeteResponseDto, RequeteResponseDto } from './dto/requete.response.dto';

const REQUETE_SELECT = {
  id: true,
  demandeurId: true,
  nature: true,
  sousServiceCible: true,
  description: true,
  statut: true,
  dateOuverture: true,
  dateCloture: true,
  createdAt: true,
  updatedAt: true,
  demandeur: { select: { utilisateur: { select: { id: true, estActif: true, nom: true, prenom: true } } } },
} satisfies Prisma.RequeteSelect;

type RequeteRow = Prisma.RequeteGetPayload<{ select: typeof REQUETE_SELECT }>;

@Injectable()
export class RequeteService {
  private readonly logger = new Logger(RequeteService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── Création ──────────────────────────────────────────────────────────────

  async create(dto: CreateRequeteDto, utilisateurId: string): Promise<RequeteResponseDto> {
    const personnel = await this.prisma.personnel.findUnique({ where: { userId: utilisateurId } });
    if (!personnel) {
      throw new ForbiddenException(
        "Aucun profil Personnel associé à ce compte — l'ouverture d'une requête Support IT est réservée au personnel.",
      );
    }

    const sousServiceCible = NATURE_SOUS_SERVICE_MAP[dto.nature];

    const created = await this.prisma.$transaction(async (tx) => {
      const requete = await tx.requete.create({
        data: {
          demandeurId: personnel.id,
          nature: dto.nature,
          sousServiceCible,
          description: dto.description,
        },
        select: REQUETE_SELECT,
      });

      // L'acteur est le compte AUTHENTIFIÉ (`utilisateurId`), pas `personnel.id`
      // qui est son profil Personnel : même personne, table différente, et
      // AuditLog.utilisateurId référence Utilisateur.
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Requete',
        entityId: requete.id,
        actorId: utilisateurId,
        details: {
          nature: dto.nature,
          sousServiceCible,
          demandeurPersonnelId: personnel.id,
          statut: requete.statut,
        },
      });

      return requete;
    });

    this.logger.log(`Requête créée (id: ${created.id}, sousService: ${sousServiceCible})`);
    return this.toDto(created);
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(query: ListRequeteQueryDto, user: AuthenticatedUser): Promise<PaginatedRequeteResponseDto> {
    const scope = await buildRequeteScopeFilter(this.prisma, user);
    const meta: PaginationMetaDto = { total: 0, page: query.page, limit: query.limit, totalPages: 1 };
    if (scope === null) return { data: [], meta };

    const where = { ...scope, statut: query.statut };
    const [rows, total] = await Promise.all([
      this.prisma.requete.findMany({
        where,
        select: REQUETE_SELECT,
        orderBy: { dateOuverture: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.requete.count({ where }),
    ]);

    return {
      data: rows.map(this.toDto),
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
    };
  }

  async findOne(id: string, user: AuthenticatedUser): Promise<RequeteResponseDto> {
    const row = await this.prisma.requete.findUnique({ where: { id }, select: REQUETE_SELECT });
    if (!row) {
      throw new NotFoundException(`Requête introuvable (id: ${id})`);
    }

    await assertCanViewRequete(this.prisma, row, user);
    return this.toDto(row);
  }

  // ── Changements de statut ─────────────────────────────────────────────────

  /** OUVERTE → EN_COURS, sans attendre une première intervention (qui le fait aussi). */
  prendreEnCharge(id: string, user: AuthenticatedUser): Promise<RequeteResponseDto> {
    return this.changerStatut(id, StatutRequete.OUVERTE, StatutRequete.EN_COURS, user);
  }

  /** EN_COURS → CLOTUREE : une requête que personne n'a prise en charge ne se clôture pas. */
  cloturer(id: string, user: AuthenticatedUser): Promise<RequeteResponseDto> {
    return this.changerStatut(id, StatutRequete.EN_COURS, StatutRequete.CLOTUREE, user);
  }

  private async changerStatut(
    id: string,
    de: StatutRequete,
    vers: 'EN_COURS' | 'CLOTUREE',
    user: AuthenticatedUser,
  ): Promise<RequeteResponseDto> {
    const row = await this.prisma.requete.findUnique({ where: { id }, select: REQUETE_SELECT });
    if (!row) {
      throw new NotFoundException(`Requête introuvable (id: ${id})`);
    }
    if (row.statut !== de) throw this.transitionRefusee(row.statut);

    await assertCanHandleRequete(this.prisma, row, user);

    const updated = await this.prisma.$transaction(async (tx) => {
      // Condition sur le statut : de deux actions simultanées, une seule
      // aboutit et prévient le demandeur.
      const { count } = await tx.requete.updateMany({
        where: { id, statut: de },
        data: { statut: vers, ...(vers === StatutRequete.CLOTUREE ? { dateCloture: new Date() } : {}) },
      });
      const row2 = await tx.requete.findUniqueOrThrow({ where: { id }, select: REQUETE_SELECT });
      if (count === 0) throw this.transitionRefusee(row2.statut);

      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Requete',
        entityId: id,
        actorId: user.id,
        details: { statutAvant: de, statutApres: vers },
      });
      await notifierDemandeur(this.notifications, tx, row2, vers, user.id);

      return row2;
    });

    this.logger.log(`Requête ${id} : ${de} → ${vers}`);
    return this.toDto(updated);
  }

  private transitionRefusee(statut: StatutRequete): ConflictException {
    const motifs: Record<StatutRequete, string> = {
      [StatutRequete.OUVERTE]: 'Cette requête doit être prise en charge avant d’être clôturée.',
      [StatutRequete.EN_COURS]: 'Cette requête est déjà prise en charge.',
      [StatutRequete.CLOTUREE]: 'Cette requête est déjà clôturée.',
    };
    return new ConflictException(motifs[statut]);
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private toDto(row: RequeteRow): RequeteResponseDto {
    return {
      id: row.id,
      demandeurId: row.demandeurId,
      demandeurNom: row.demandeur.utilisateur.nom,
      demandeurPrenom: row.demandeur.utilisateur.prenom,
      nature: row.nature,
      sousServiceCible: row.sousServiceCible,
      description: row.description,
      statut: row.statut,
      dateOuverture: row.dateOuverture,
      dateCloture: row.dateCloture,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
