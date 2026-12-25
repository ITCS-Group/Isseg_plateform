import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, StatutReservation } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { ReservationResponseDto } from './dto/reservation.response.dto';

const RESERVATION_SELECT = {
  id: true,
  ouvrageId: true,
  abonneId: true,
  dateReservation: true,
  statut: true,
  createdAt: true,
  updatedAt: true,
  ouvrage: { select: { titre: true } },
} satisfies Prisma.ReservationSelect;

type ReservationRow = Prisma.ReservationGetPayload<{ select: typeof RESERVATION_SELECT }>;

const MESSAGE_DEJA_RESERVE = 'Une réservation en attente existe déjà pour cet ouvrage.';

@Injectable()
export class ReservationService {
  private readonly logger = new Logger(ReservationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Réserve pour l'utilisateur authentifié (résolu en Abonne).
   *
   * Contrôles et création dans une transaction qui verrouille l'abonné : deux
   * demandes simultanées du même abonné passent l'une après l'autre. L'index
   * unique partiel `Reservation_abonneId_ouvrageId_en_attente_key` (créé par la
   * migration, Prisma ne sait pas le décrire) reste le dernier rempart.
   */
  async create(dto: CreateReservationDto, utilisateurId: string): Promise<ReservationResponseDto> {
    let created: ReservationRow;
    try {
      created = await this.prisma.$transaction((tx) => this.reserver(tx, dto.ouvrageId, utilisateurId));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(MESSAGE_DEJA_RESERVE);
      }
      throw error;
    }

    this.logger.log(`Reservation créée (ouvrageId: ${created.ouvrageId}, abonneId: ${created.abonneId})`);
    return this.toDto(created);
  }

  private async reserver(
    tx: Prisma.TransactionClient,
    ouvrageId: string,
    utilisateurId: string,
  ): Promise<ReservationRow> {
    await tx.$queryRaw`SELECT "id" FROM "Abonne" WHERE "utilisateurId" = ${utilisateurId} FOR UPDATE`;

    const ouvrage = await tx.ouvrage.findUnique({
      where: { id: ouvrageId },
      select: { exemplairesDisponibles: true },
    });
    if (!ouvrage) {
      throw new NotFoundException(`Ouvrage introuvable (id: ${ouvrageId})`);
    }
    if (ouvrage.exemplairesDisponibles > 0) {
      throw new ConflictException(
        'Des exemplaires sont disponibles — empruntez directement plutôt que réserver.',
      );
    }

    const abonne = await tx.abonne.findUnique({ where: { utilisateurId }, select: { id: true } });
    if (!abonne) {
      throw new NotFoundException(
        `Aucun profil abonné pour cet utilisateur (id: ${utilisateurId}).`,
      );
    }

    const existing = await tx.reservation.findFirst({
      where: { ouvrageId, abonneId: abonne.id, statut: StatutReservation.EN_ATTENTE },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(MESSAGE_DEJA_RESERVE);
    }

    const reservation = await tx.reservation.create({
      data: { ouvrageId, abonneId: abonne.id },
      select: RESERVATION_SELECT,
    });
    await this.audit.record(tx, {
      action: 'CREATE',
      entity: 'Reservation',
      entityId: reservation.id,
      actorId: utilisateurId,
      details: { ouvrageId, abonneId: abonne.id },
    });
    return reservation;
  }

  private toDto(row: ReservationRow): ReservationResponseDto {
    return {
      id: row.id,
      ouvrageId: row.ouvrageId,
      ouvrageTitre: row.ouvrage.titre,
      abonneId: row.abonneId,
      dateReservation: row.dateReservation,
      statut: row.statut,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
