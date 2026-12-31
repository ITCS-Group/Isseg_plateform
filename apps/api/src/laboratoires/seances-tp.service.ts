import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TypeMouvementConsommable } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { enHeure, enMinutes, versIso } from '../emploi-du-temps/horaires';
import { AccesService } from './acces.service';
import type {
  AnnulerDto,
  EnregistrerSeanceDto,
  ListSeancesQueryDto,
  PaginatedSeancesTpDto,
  SeanceTpDto,
} from './dto/laboratoires.dto';
import type { Appelant } from './laboratoires.config';
import { CLASSE_SELECT } from './laboratoires.service';
import {
  CLE_DEJA_UTILISEE,
  dateConstatee,
  filtrePeriode,
  OPTIONS_TX,
  quantitePositive,
  sansDoublon,
} from './saisie';
import { StocksService } from './stocks.service';

const SEANCE_INTROUVABLE = 'Séance introuvable';

const SEANCE_SELECT = {
  id: true,
  laboratoireId: true,
  date: true,
  debut: true,
  fin: true,
  intitule: true,
  effectif: true,
  observations: true,
  annuleeLe: true,
  motifAnnulation: true,
  classe: { select: CLASSE_SELECT },
  consommations: {
    select: { quantite: true, consommable: { select: { id: true, designation: true, unite: true } } },
    orderBy: { consommable: { designation: 'asc' } },
  },
} satisfies Prisma.SeanceTpSelect;

const versSeance = ({
  consommations,
  ...s
}: Prisma.SeanceTpGetPayload<{ select: typeof SEANCE_SELECT }>): SeanceTpDto => ({
  ...s,
  date: versIso(s.date),
  debut: enHeure(s.debut),
  fin: enHeure(s.fin),
  consommations: consommations.map(({ quantite, consommable: { id, ...c } }) => ({
    consommableId: id,
    ...c,
    quantite: quantite.toFixed(),
  })),
});

/**
 * Séances de travaux pratiques tenues. Ce qu'elles consomment sort du stock
 * dans la même transaction ; une séance erronée s'annule en entier, avec un
 * motif, et le stock est rendu.
 */
@Injectable()
export class SeancesTpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly acces: AccesService,
    private readonly stocks: StocksService,
  ) {}

  async lister(laboratoireId: string, query: ListSeancesQueryDto, user: Appelant): Promise<PaginatedSeancesTpDto> {
    await this.acces.exigerLecture(laboratoireId, user);
    const where: Prisma.SeanceTpWhereInput = {
      laboratoireId,
      ...filtrePeriode(query.du, query.au),
      ...(query.classeId ? { classeId: query.classeId } : {}),
      ...(query.inclureAnnules === 'true' ? {} : { annuleeLe: null }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.seanceTp.findMany({
        where,
        select: SEANCE_SELECT,
        orderBy: [{ date: 'desc' }, { debut: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.seanceTp.count({ where }),
    ]);
    return { data: rows.map(versSeance), meta: metaPagination(total, query.page, query.limit) };
  }

  async enregistrer(laboratoireId: string, dto: EnregistrerSeanceDto, user: Appelant): Promise<SeanceTpDto> {
    const date = dateConstatee(dto.date);
    const debut = enMinutes(dto.debut);
    const fin = enMinutes(dto.fin);
    if (debut >= fin) throw new BadRequestException('La fin de la séance doit suivre son début');
    const consommations = new Map(
      (dto.consommations ?? []).map((c) => [c.consommableId, quantitePositive(c.quantite)]),
    );

    return sansDoublon(
      dto.cleIdempotence,
      (cle) => this.rejouer(cle, laboratoireId, user),
      () =>
        this.prisma.$transaction(async (tx) => {
          await this.acces.exigerSaisie(tx, laboratoireId, user);
          if (dto.classeId && !(await tx.classe.findUnique({ where: { id: dto.classeId }, select: { id: true } }))) {
            throw new NotFoundException('Classe introuvable');
          }
          const consommables = await this.stocks.verrouillerTous(tx, [...consommations.keys()]);
          if (
            consommables.length !== consommations.size ||
            consommables.some((c) => c.laboratoireId !== laboratoireId)
          ) {
            throw new NotFoundException('Un consommable est introuvable dans ce laboratoire');
          }
          const { id } = await tx.seanceTp.create({
            data: {
              laboratoireId,
              date,
              debut,
              fin,
              intitule: dto.intitule,
              classeId: dto.classeId ?? null,
              effectif: dto.effectif,
              observations: dto.observations ?? null,
              saisieParId: user.id,
              cleIdempotence: dto.cleIdempotence ?? null,
            },
            select: { id: true },
          });
          for (const c of consommables) {
            const quantite = consommations.get(c.id) as Prisma.Decimal;
            await this.stocks.appliquer(tx, c, quantite.neg(), user);
          }
          await tx.mouvementConsommable.createMany({
            data: consommables.map((c) => ({
              consommableId: c.id,
              seanceId: id,
              type: TypeMouvementConsommable.SORTIE,
              date,
              quantite: consommations.get(c.id) as Prisma.Decimal,
              saisiParId: user.id,
            })),
          });
          await this.audit.record(tx, {
            action: 'CREATE',
            entity: 'SeanceTp',
            entityId: id,
            actorId: user.id,
            details: {
              laboratoireId,
              date: dto.date,
              debut: dto.debut,
              fin: dto.fin,
              classeId: dto.classeId ?? null,
              effectif: dto.effectif,
              consommations: consommables.map((c) => ({
                consommableId: c.id,
                quantite: consommations.get(c.id)?.toFixed(),
              })),
            },
          });
          return versSeance(await tx.seanceTp.findUniqueOrThrow({ where: { id }, select: SEANCE_SELECT }));
        }, OPTIONS_TX),
    );
  }

  async annuler(id: string, dto: AnnulerDto, user: Appelant): Promise<SeanceTpDto> {
    return this.prisma.$transaction(async (tx) => {
      const [seance] = await tx.$queryRaw<Array<{ laboratoireId: string; annuleeLe: Date | null }>>`
        SELECT "laboratoireId", "annuleeLe" FROM "SeanceTp" WHERE "id" = ${id} FOR UPDATE`;
      if (!seance) throw new NotFoundException(SEANCE_INTROUVABLE);
      await this.acces.exigerSaisie(tx, seance.laboratoireId, user);
      if (seance.annuleeLe) throw new ConflictException('Séance déjà annulée');

      const sorties = await tx.mouvementConsommable.findMany({
        where: { seanceId: id },
        select: { consommableId: true, quantite: true },
      });
      const consommables = await this.stocks.verrouillerTous(
        tx,
        sorties.map((s) => s.consommableId),
      );
      const rendu = new Map(sorties.map((s) => [s.consommableId, s.quantite]));
      for (const c of consommables) {
        await this.stocks.appliquer(tx, c, rendu.get(c.id) as Prisma.Decimal, user);
      }
      const annuleLe = new Date();
      await tx.mouvementConsommable.updateMany({
        where: { seanceId: id },
        data: { annuleLe, annuleParId: user.id, motifAnnulation: dto.motif },
      });
      await tx.seanceTp.update({
        where: { id },
        data: { annuleeLe: annuleLe, annuleeParId: user.id, motifAnnulation: dto.motif },
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'SeanceTp',
        entityId: id,
        actorId: user.id,
        details: { annulation: true, laboratoireId: seance.laboratoireId, motif: dto.motif },
      });
      return versSeance(await tx.seanceTp.findUniqueOrThrow({ where: { id }, select: SEANCE_SELECT }));
    }, OPTIONS_TX);
  }

  private async rejouer(cle: string, laboratoireId: string, user: Appelant): Promise<SeanceTpDto | null> {
    const seance = await this.prisma.seanceTp.findUnique({
      where: { cleIdempotence: cle },
      select: { ...SEANCE_SELECT, saisieParId: true },
    });
    if (!seance) return null;
    const { saisieParId, ...reste } = seance;
    if (saisieParId !== user.id || reste.laboratoireId !== laboratoireId) {
      throw new ConflictException(CLE_DEJA_UTILISEE);
    }
    return versSeance(reste);
  }
}
