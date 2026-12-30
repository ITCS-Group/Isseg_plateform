import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { PrismaService } from '../database/prisma/prisma.service';
import { filtreClassesActivesDeLEtudiant } from '../lms-moodle/moodle-sync.service';
import {
  COURS_PLACABLE_SELECT,
  CRENEAU_SELECT,
  LOCAL_SELECT,
  versCours,
  versCoursEtClasse,
  versCreneau,
} from './creneaux.lecture';
import type {
  CoursDeClasseQueryDto,
  ListClassesQueryDto,
  ListCreneauxQueryDto,
  PaginatedClassesDto,
  PaginatedCoursPlacablesDto,
  PaginatedCreneauxDto,
  PeriodeQueryDto,
  PlaceDto,
  SeanceDto,
  SeancesQueryDto,
} from './dto/emploi-du-temps.dto';
import { type Appelant, HabilitationsEmploiDuTempsService } from './habilitations.service';
import { developper, ecartJours, enHeure, type Place, versDate } from './horaires';

/** Six semaines : de quoi afficher un mois entier, sans réponse démesurée. */
const PERIODE_MAX_JOURS = 42;

const versPlace = (p: Place): PlaceDto => ({
  date: p.date,
  heureDebut: enHeure(p.debut),
  heureFin: enHeure(p.fin),
});

/** Lecture de l'emploi du temps : semaine type, séances datées, vue personnelle. */
@Injectable()
export class SeancesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly habilitations: HabilitationsEmploiDuTempsService,
  ) {}

  async creneaux(query: ListCreneauxQueryDto, user: Appelant): Promise<PaginatedCreneauxDto> {
    const where: Prisma.CreneauCoursWhereInput = {
      semestreId: query.semestreId,
      localId: query.localId,
      coursClasse: await this.filtreCours(query, user),
    };
    const [rows, total] = await Promise.all([
      this.prisma.creneauCours.findMany({
        where,
        select: CRENEAU_SELECT,
        orderBy: [{ jour: 'asc' }, { debut: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.creneauCours.count({ where }),
    ]);
    return { data: rows.map(versCreneau), meta: metaPagination(total, query.page, query.limit) };
  }

  /** Classes dont l'appelant peut lire l'emploi du temps, pour en choisir une. */
  async classes(query: ListClassesQueryDto, user: Appelant): Promise<PaginatedClassesDto> {
    const filieres = await this.habilitations.filieresEnLecture(user);
    const contient = query.q ? { contains: query.q, mode: 'insensitive' as const } : undefined;
    const where: Prisma.ClasseWhereInput = {
      ...(filieres && { filiereId: { in: filieres } }),
      ...(contient && { OR: [{ codeClasse: contient }, { libelle: contient }] }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.classe.findMany({
        where,
        select: { id: true, codeClasse: true, libelle: true },
        orderBy: { codeClasse: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.classe.count({ where }),
    ]);
    return {
      data: rows.map(({ id, codeClasse, libelle }) => ({ id, code: codeClasse, libelle })),
      meta: metaPagination(total, query.page, query.limit),
    };
  }

  /** Cours rattachés à une classe, donc plaçables dans son emploi du temps. */
  async coursDeClasse(query: CoursDeClasseQueryDto, user: Appelant): Promise<PaginatedCoursPlacablesDto> {
    const where = await this.filtreCours(query, user);
    const [rows, total] = await Promise.all([
      this.prisma.coursClasse.findMany({
        where,
        select: COURS_PLACABLE_SELECT,
        orderBy: { cours: { codeCours: 'asc' } },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.coursClasse.count({ where }),
    ]);
    return { data: rows.map(versCours), meta: metaPagination(total, query.page, query.limit) };
  }

  async seances(query: SeancesQueryDto, user: Appelant): Promise<SeanceDto[]> {
    if (!query.classeId && !query.enseignantId && !query.localId) {
      throw new BadRequestException('Indiquez une classe, un enseignant ou une salle.');
    }
    const { localId } = query;
    const seances = await this.developperPeriode(query, {
      coursClasse: await this.filtreCours(query, user),
      ...(localId && { OR: [{ localId }, { exceptions: { some: { localId } } }] }),
    });
    // Une séance déplacée quitte ou rejoint la salle : le filtre se refait par séance.
    return localId ? seances.filter((s) => s.local?.id === localId) : seances;
  }

  /** Mes cours si j'enseigne, ceux de ma classe si j'étudie (année active). */
  async mesSeances(periode: PeriodeQueryDto, user: Appelant): Promise<SeanceDto[]> {
    const miens: Prisma.CreneauCoursWhereInput[] = [];
    if (user.roles.includes('ENSEIGNANT')) {
      miens.push({ coursClasse: { cours: { enseignant: { personnel: { userId: user.id } } } } });
    }
    if (user.roles.includes('ETUDIANT')) {
      miens.push({
        semestre: { anneeUniversitaire: { estActive: true } },
        coursClasse: { classe: filtreClassesActivesDeLEtudiant(user.id) },
      });
    }
    this.controlerPeriode(periode);
    return miens.length === 0 ? [] : this.developperPeriode(periode, { OR: miens });
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private async filtreCours(
    query: { classeId?: string; enseignantId?: string },
    user: Appelant,
  ): Promise<Prisma.CoursClasseWhereInput> {
    const filieres = await this.habilitations.filieresEnLecture(user);
    return {
      classeId: query.classeId,
      ...(query.enseignantId && { cours: { enseignantId: query.enseignantId } }),
      ...(filieres && { classe: { filiereId: { in: filieres } } }),
    };
  }

  private controlerPeriode({ du, au }: PeriodeQueryDto): void {
    const jours = ecartJours(du, au);
    if (jours < 0) throw new BadRequestException('La période doit finir après son début.');
    if (jours > PERIODE_MAX_JOURS) {
      throw new BadRequestException(`Période trop longue : ${PERIODE_MAX_JOURS} jours au plus.`);
    }
  }

  private async developperPeriode(
    periode: PeriodeQueryDto,
    filtre: Prisma.CreneauCoursWhereInput,
  ): Promise<SeanceDto[]> {
    this.controlerPeriode(periode);
    const [du, au] = [versDate(periode.du), versDate(periode.au)];
    const creneaux = await this.prisma.creneauCours.findMany({
      where: { AND: [filtre, { semestre: { dateDebut: { lte: au }, dateFin: { gte: du } } }] },
      select: {
        ...CRENEAU_SELECT,
        semestre: { select: { dateDebut: true, dateFin: true } },
        exceptions: {
          where: { OR: [{ dateOrigine: { gte: du, lte: au } }, { nouvelleDate: { gte: du, lte: au } }] },
          select: {
            dateOrigine: true,
            type: true,
            motif: true,
            nouvelleDate: true,
            nouveauDebut: true,
            nouvelleFin: true,
            local: { select: LOCAL_SELECT },
          },
        },
      },
    });
    return creneaux
      .flatMap((c) =>
        developper(c, periode.du, periode.au).map(
          (s): SeanceDto => ({
            creneauId: c.id,
            ...versPlace(s),
            statut: s.statut,
            ...versCoursEtClasse(c),
            local: s.local,
            motif: s.motif,
            autre: s.autre && versPlace(s.autre),
          }),
        ),
      )
      .sort((a, b) => `${a.date} ${a.heureDebut}`.localeCompare(`${b.date} ${b.heureDebut}`));
  }
}
