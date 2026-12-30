import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import type {
  CreerSemestreDto,
  DatesSemestreDto,
  ListSemestresQueryDto,
  PaginatedSemestresDto,
  SemestreDto,
} from './dto/emploi-du-temps.dto';
import { dateFr, versDate, versIso } from './horaires';

const SEMESTRE_SELECT = {
  id: true,
  anneeId: true,
  numero: true,
  dateDebut: true,
  dateFin: true,
  anneeUniversitaire: { select: { libelle: true, estActive: true, dateDebut: true, dateFin: true } },
} satisfies Prisma.SemestreAcademiqueSelect;

type SemestreRow = Prisma.SemestreAcademiqueGetPayload<{ select: typeof SEMESTRE_SELECT }>;

function versDto(s: SemestreRow): SemestreDto {
  return {
    id: s.id,
    anneeId: s.anneeId,
    anneeLibelle: s.anneeUniversitaire.libelle,
    anneeActive: s.anneeUniversitaire.estActive,
    numero: s.numero,
    dateDebut: versIso(s.dateDebut),
    dateFin: versIso(s.dateFin),
  };
}

/**
 * Dates des semestres, saisies une fois par année. HYPOTHÈSE V1 : un même
 * calendrier pour toutes les classes, deux semestres sans chevauchement.
 */
@Injectable()
export class SemestresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async lister(query: ListSemestresQueryDto): Promise<PaginatedSemestresDto> {
    const where: Prisma.SemestreAcademiqueWhereInput = { anneeId: query.anneeId };
    const [rows, total] = await Promise.all([
      this.prisma.semestreAcademique.findMany({
        where,
        select: SEMESTRE_SELECT,
        orderBy: { dateDebut: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.semestreAcademique.count({ where }),
    ]);
    return { data: rows.map(versDto), meta: metaPagination(total, query.page, query.limit) };
  }

  async creer(dto: CreerSemestreDto, actorId: string): Promise<SemestreDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.verrouiller(tx);
      const annee = await tx.anneeUniversitaire.findUnique({ where: { id: dto.anneeId } });
      if (!annee) throw new NotFoundException('Année universitaire introuvable.');
      const existant = await tx.semestreAcademique.findUnique({
        where: { anneeId_numero: { anneeId: dto.anneeId, numero: dto.numero } },
        select: { id: true },
      });
      if (existant) {
        throw new ConflictException(`Le semestre ${dto.numero} de ${annee.libelle} existe déjà.`);
      }
      await this.controlerDates(tx, dto, annee, null);
      const cree = await tx.semestreAcademique.create({
        data: {
          anneeId: dto.anneeId,
          numero: dto.numero,
          dateDebut: versDate(dto.dateDebut),
          dateFin: versDate(dto.dateFin),
        },
        select: SEMESTRE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'SemestreAcademique',
        entityId: cree.id,
        actorId,
        details: { anneeId: dto.anneeId, numero: dto.numero, dateDebut: dto.dateDebut, dateFin: dto.dateFin },
      });
      return versDto(cree);
    });
  }

  /** Nouvelles dates ; aucune séance annulée ou déplacée ne doit en sortir. */
  async modifier(id: string, dto: DatesSemestreDto, actorId: string): Promise<SemestreDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.verrouiller(tx);
      // Même verrou que les créneaux : aucune séance n'est déplacée entre-temps.
      await tx.$queryRaw`SELECT "id" FROM "SemestreAcademique" WHERE "id" = ${id} FOR UPDATE`;
      const avant = await tx.semestreAcademique.findUnique({ where: { id }, select: SEMESTRE_SELECT });
      if (!avant) throw new NotFoundException('Semestre introuvable.');
      await this.controlerDates(tx, dto, avant.anneeUniversitaire, id);

      const debut = versDate(dto.dateDebut);
      const fin = versDate(dto.dateFin);
      const dehors = await tx.exceptionSeance.count({
        where: {
          creneau: { semestreId: id },
          OR: [
            { dateOrigine: { lt: debut } },
            { dateOrigine: { gt: fin } },
            { nouvelleDate: { lt: debut } },
            { nouvelleDate: { gt: fin } },
          ],
        },
      });
      if (dehors > 0) {
        throw new ConflictException(
          `${dehors} séance(s) annulée(s) ou déplacée(s) sortiraient du semestre : rétablissez-les d'abord.`,
        );
      }

      const apres = await tx.semestreAcademique.update({
        where: { id },
        data: { dateDebut: debut, dateFin: fin },
        select: SEMESTRE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'SemestreAcademique',
        entityId: id,
        actorId,
        details: {
          avant: { dateDebut: versIso(avant.dateDebut), dateFin: versIso(avant.dateFin) },
          apres: { dateDebut: dto.dateDebut, dateFin: dto.dateFin },
        },
      });
      return versDto(apres);
    });
  }

  /** Une seule écriture de semestre à la fois : le chevauchement se juge sur l'ensemble. */
  private async verrouiller(tx: Prisma.TransactionClient): Promise<void> {
    await tx.$executeRaw`LOCK TABLE "SemestreAcademique" IN SHARE ROW EXCLUSIVE MODE`;
  }

  private async controlerDates(
    tx: Prisma.TransactionClient,
    dto: DatesSemestreDto,
    annee: { libelle: string; dateDebut: Date; dateFin: Date },
    exclu: string | null,
  ): Promise<void> {
    if (dto.dateDebut >= dto.dateFin) {
      throw new BadRequestException('Le semestre doit finir après son début.');
    }
    const [debutAnnee, finAnnee] = [versIso(annee.dateDebut), versIso(annee.dateFin)];
    if (dto.dateDebut < debutAnnee || dto.dateFin > finAnnee) {
      throw new UnprocessableEntityException(
        `Le semestre doit tenir dans l'année ${annee.libelle}, du ${dateFr(debutAnnee)} au ${dateFr(finAnnee)}.`,
      );
    }
    const autre = await tx.semestreAcademique.findFirst({
      where: {
        ...(exclu && { id: { not: exclu } }),
        dateDebut: { lte: versDate(dto.dateFin) },
        dateFin: { gte: versDate(dto.dateDebut) },
      },
      select: SEMESTRE_SELECT,
    });
    if (autre) {
      throw new ConflictException(
        `Ces dates chevauchent le semestre ${autre.numero} de ${autre.anneeUniversitaire.libelle}, ` +
          `du ${dateFr(versIso(autre.dateDebut))} au ${dateFr(versIso(autre.dateFin))}.`,
      );
    }
  }
}
