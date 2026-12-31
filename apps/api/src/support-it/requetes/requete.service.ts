import { ConflictException, Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { Prisma, SousServiceIT, StatutRequete } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import {
  assertCanHandleRequete,
  assertCanViewRequete,
  buildMesRequetesFilter,
  buildRequeteScopeFilter,
} from '../common/requete-access.helper';
import { NATURE_SOUS_SERVICE_MAP } from '../common/nature-sous-service.mapping';
import { notifierDemandeur, notifierTechnicien } from '../common/requete-notification.helper';
import type { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { CreateRequeteDto } from './dto/create-requete.dto';
import { ListRequeteQueryDto } from './dto/list-requete-query.dto';
import {
  PaginatedRequeteResponseDto,
  PaginatedTechnicienDisponibleDto,
  RequeteResponseDto,
} from './dto/requete.response.dto';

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
  priseEnChargeLe: true,
  priseEnChargePar: { select: { nom: true, prenom: true } },
  technicien: {
    select: { id: true, personnel: { select: { utilisateur: { select: { nom: true, prenom: true } } } } },
  },
} satisfies Prisma.RequeteSelect;

/** Techniciens qui peuvent réellement traiter une requête du sous-service. */
const techniciensEnActivite = (sousService: SousServiceIT): Prisma.TechnicienWhereInput => ({
  sousService,
  personnel: {
    actif: true,
    utilisateur: { estActif: true, roles: { some: { role: { nomRole: 'TECHNICIEN' } } } },
  },
});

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
    const scope = query.mesRequetes
      ? await buildMesRequetesFilter(this.prisma, user)
      : await buildRequeteScopeFilter(this.prisma, user);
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
    const priseEnCharge = vers === StatutRequete.EN_COURS ? await this.priseEnCharge(row, user) : {};

    const updated = await this.prisma.$transaction(async (tx) => {
      // Condition sur le statut : de deux actions simultanées, une seule
      // aboutit et prévient le demandeur.
      const { count } = await tx.requete.updateMany({
        where: { id, statut: de },
        data: {
          statut: vers,
          ...priseEnCharge,
          ...(vers === StatutRequete.CLOTUREE ? { dateCloture: new Date() } : {}),
        },
      });
      const row2 = await tx.requete.findUniqueOrThrow({ where: { id }, select: REQUETE_SELECT });
      if (count === 0) throw this.transitionRefusee(row2.statut);

      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Requete',
        entityId: id,
        actorId: user.id,
        details: { statutAvant: de, statutApres: vers, technicienId: row2.technicien?.id },
      });
      await notifierDemandeur(this.notifications, tx, row2, vers, user.id);

      return row2;
    });

    this.logger.log(`Requête ${id} : ${de} → ${vers}`);
    return this.toDto(updated);
  }

  /** Un technicien du sous-service se voit confier la requête qu'il prend en charge. */
  private async priseEnCharge(row: RequeteRow, user: AuthenticatedUser) {
    const technicien = user.roles.includes('TECHNICIEN')
      ? await this.prisma.technicien.findFirst({
          where: { sousService: row.sousServiceCible, personnel: { userId: user.id } },
          select: { id: true },
        })
      : null;
    return {
      priseEnChargeParId: user.id,
      priseEnChargeLe: new Date(),
      ...(technicien && { technicienId: technicien.id }),
    };
  }

  // ── Désignation d'un technicien ───────────────────────────────────────────

  async techniciens(id: string, query: PaginationDto): Promise<PaginatedTechnicienDisponibleDto> {
    const requete = await this.prisma.requete.findUnique({ where: { id }, select: { sousServiceCible: true } });
    if (!requete) throw new NotFoundException(`Requête introuvable (id: ${id})`);

    const { page, limit } = query;
    const where = techniciensEnActivite(requete.sousServiceCible);
    const [rows, total] = await Promise.all([
      this.prisma.technicien.findMany({
        where,
        select: {
          id: true,
          personnel: { select: { utilisateur: { select: { nom: true, prenom: true } } } },
          _count: { select: { requetes: { where: { statut: StatutRequete.EN_COURS } } } },
        },
        orderBy: [
          { personnel: { utilisateur: { nom: 'asc' } } },
          { personnel: { utilisateur: { prenom: 'asc' } } },
          { id: 'asc' },
        ],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.technicien.count({ where }),
    ]);
    return {
      data: rows.map((t) => ({ id: t.id, ...t.personnel.utilisateur, requetesEnCours: t._count.requetes })),
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  /**
   * Confie une requête non clôturée à un technicien de son sous-service, et la
   * prend en charge si elle est encore ouverte. La requête est verrouillée :
   * deux désignations simultanées se suivent, et une clôture n'est pas écrasée.
   * Désigner le même technicien ne change rien et ne le prévient pas de nouveau.
   */
  async confier(id: string, technicienId: string, user: AuthenticatedUser): Promise<RequeteResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Requete" WHERE "id" = ${id} FOR UPDATE`;
      const avant = await tx.requete.findUnique({ where: { id }, select: REQUETE_SELECT });
      if (!avant) throw new NotFoundException(`Requête introuvable (id: ${id})`);
      if (avant.statut === StatutRequete.CLOTUREE) throw this.transitionRefusee(avant.statut);
      if (avant.technicien?.id === technicienId && avant.statut === StatutRequete.EN_COURS) {
        return this.toDto(avant);
      }

      const technicien = await tx.technicien.findFirst({
        where: { id: technicienId, ...techniciensEnActivite(avant.sousServiceCible) },
        select: { personnel: { select: { userId: true } } },
      });
      if (!technicien) {
        throw new ConflictException(
          'Cette personne ne peut pas traiter cette requête : elle n’est plus en activité, ou relève d’un autre sous-service.',
        );
      }

      const ouverte = avant.statut === StatutRequete.OUVERTE;
      const apres = await tx.requete.update({
        where: { id },
        data: {
          technicienId,
          ...(ouverte && {
            statut: StatutRequete.EN_COURS,
            priseEnChargeParId: user.id,
            priseEnChargeLe: new Date(),
          }),
        },
        select: REQUETE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Requete',
        entityId: id,
        actorId: user.id,
        details: {
          statutAvant: avant.statut,
          statutApres: apres.statut,
          technicienAvant: avant.technicien?.id ?? null,
          technicienId,
        },
      });
      if (ouverte) {
        await notifierDemandeur(this.notifications, tx, apres, StatutRequete.EN_COURS, user.id);
      }
      await notifierTechnicien(this.notifications, tx, apres, technicien.personnel.userId, user.id);
      return this.toDto(apres);
    });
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
      priseEnChargePar: row.priseEnChargePar
        ? { nom: row.priseEnChargePar.nom, prenom: row.priseEnChargePar.prenom }
        : null,
      priseEnChargeLe: row.priseEnChargeLe,
      technicien: row.technicien
        ? {
            id: row.technicien.id,
            nom: row.technicien.personnel.utilisateur.nom,
            prenom: row.technicien.personnel.utilisateur.prenom,
          }
        : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
