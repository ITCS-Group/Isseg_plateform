import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma/prisma.service';
import { BibliothequeStatsResponseDto } from './dto/bibliotheque-stats.response.dto';

@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Une seule requête : sept en parallèle occupaient sept connexions par affichage. */
  async dashboard(): Promise<BibliothequeStatsResponseDto> {
    const [stats] = await this.prisma.$queryRaw<[BibliothequeStatsResponseDto]>`
      SELECT ouvrages.*, emprunts.*,
        (SELECT COUNT(*)::int FROM "Reservation"
          WHERE "statut" = 'EN_ATTENTE') AS "reservationsEnAttente",
        (SELECT COUNT(*)::int FROM "Abonne") AS "totalAbonnes",
        (SELECT COUNT(*)::int FROM "DocumentAcademique") AS "totalDocumentsAcademiques"
      FROM (
        SELECT COUNT(*)::int AS "totalOuvrages",
          COALESCE(SUM("nombreExemplaires"), 0)::int AS "totalExemplaires",
          COALESCE(SUM("exemplairesDisponibles"), 0)::int AS "exemplairesDisponibles"
        FROM "Ouvrage"
      ) ouvrages
      CROSS JOIN (
        SELECT COUNT(*) FILTER (WHERE "statut" = 'EN_COURS')::int AS "empruntsEnCours",
          COUNT(*) FILTER (WHERE "statut" = 'EN_RETARD')::int AS "empruntsEnRetard"
        FROM "Emprunt"
      ) emprunts`;
    return stats;
  }
}
