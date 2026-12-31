import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { ecartJours, versDate } from '../emploi-du-temps/horaires';
import { AccesService } from './acces.service';
import type {
  BilanLaboratoireDto,
  BilanLaboratoireQueryDto,
  CreerEquipementDto,
  CreerLaboratoireDto,
  EquipementDto,
  LaboratoireDetailDto,
  LaboratoireDto,
  ListClassesLaboratoiresQueryDto,
  ListEquipementsQueryDto,
  ListLaboratoiresQueryDto,
  ModifierEquipementDto,
  ModifierLaboratoireDto,
  PaginatedClassesLaboratoiresDto,
  PaginatedEquipementsDto,
  PaginatedLaboratoiresDto,
} from './dto/laboratoires.dto';
import type { Appelant } from './laboratoires.config';

type Tx = Prisma.TransactionClient;

export const MESSAGE_VERSION = 'La fiche a été modifiée entre-temps : relire puis recommencer';
const EQUIPEMENT_INTROUVABLE = 'Équipement introuvable';
/** Un bilan couvre une année au plus (réponse légère, réseau lent). */
const BILAN_MAX_JOURS = 366;
const BILAN_MAX_CONSOMMABLES = 200;

const LABORATOIRE_SELECT = {
  id: true,
  code: true,
  libelle: true,
  actif: true,
  version: true,
  responsableId: true,
  local: { select: { id: true, code: true, libelle: true, batiment: true } },
  responsable: { select: { id: true, nom: true, prenom: true } },
} satisfies Prisma.LaboratoireSelect;

const EQUIPEMENT_SELECT = {
  id: true,
  designation: true,
  quantite: true,
  enPanne: true,
  observations: true,
  version: true,
} satisfies Prisma.EquipementLaboratoireSelect;

export const CLASSE_SELECT = { id: true, codeClasse: true, libelle: true } satisfies Prisma.ClasseSelect;

type LigneLaboratoire = Prisma.LaboratoireGetPayload<{ select: typeof LABORATOIRE_SELECT }>;

/**
 * Laboratoires, matériel et bilan d'une période. Rien n'est supprimé : un
 * laboratoire se désactive, un matériel sorti passe à la quantité 0.
 */
@Injectable()
export class LaboratoiresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly acces: AccesService,
  ) {}

  // ── Laboratoires ──────────────────────────────────────────────────────────

  async lister(query: ListLaboratoiresQueryDto, user: Appelant): Promise<PaginatedLaboratoiresDto> {
    const where: Prisma.LaboratoireWhereInput = {
      ...this.acces.visibles(user),
      ...(query.actif ? { actif: query.actif === 'true' } : {}),
      ...(query.q
        ? {
            OR: [
              { code: { contains: query.q, mode: 'insensitive' } },
              { libelle: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.laboratoire.findMany({
        where,
        select: LABORATOIRE_SELECT,
        orderBy: [{ actif: 'desc' }, { libelle: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.laboratoire.count({ where }),
    ]);
    return {
      data: rows.map((l) => this.versLaboratoire(l, user)),
      meta: metaPagination(total, query.page, query.limit),
    };
  }

  async detail(id: string, user: Appelant): Promise<LaboratoireDetailDto> {
    await this.acces.exigerLecture(id, user);
    const [laboratoire, equipements, equipementsEnPanne, consommables, consommablesSousSeuil] = await Promise.all([
      this.prisma.laboratoire.findUniqueOrThrow({ where: { id }, select: LABORATOIRE_SELECT }),
      this.prisma.equipementLaboratoire.count({ where: { laboratoireId: id, quantite: { gt: 0 } } }),
      this.prisma.equipementLaboratoire.count({ where: { laboratoireId: id, enPanne: { gt: 0 } } }),
      this.prisma.consommableLaboratoire.count({ where: { laboratoireId: id } }),
      this.prisma.consommableLaboratoire.count({
        where: { laboratoireId: id, stock: { lte: this.prisma.consommableLaboratoire.fields.seuilAlerte } },
      }),
    ]);
    return {
      ...this.versLaboratoire(laboratoire, user),
      equipements,
      equipementsEnPanne,
      consommables,
      consommablesSousSeuil,
    };
  }

  async creer(dto: CreerLaboratoireDto, user: Appelant): Promise<LaboratoireDetailDto> {
    const donnees = {
      libelle: dto.libelle,
      localId: dto.localId ?? null,
      responsableId: dto.responsableId ?? null,
    };
    const id = await this.prisma.$transaction(async (tx) => {
      await this.verifierLocal(tx, donnees.localId);
      await this.verifierResponsable(tx, donnees.responsableId);
      const { id: cree } = await tx.laboratoire
        .create({ data: { code: dto.code, ...donnees }, select: { id: true } })
        .catch((e: unknown) => this.doublon(e, 'Ce code désigne déjà un laboratoire'));
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Laboratoire',
        entityId: cree,
        actorId: user.id,
        details: { code: dto.code, ...donnees },
      });
      return cree;
    });
    return this.detail(id, user);
  }

  async modifier(id: string, dto: ModifierLaboratoireDto, user: Appelant): Promise<LaboratoireDetailDto> {
    const apres = {
      libelle: dto.libelle,
      localId: dto.localId ?? null,
      responsableId: dto.responsableId ?? null,
      actif: dto.actif,
    };
    await this.prisma.$transaction(async (tx) => {
      const avant = await tx.laboratoire.findUnique({
        where: { id },
        select: { libelle: true, localId: true, responsableId: true, actif: true },
      });
      if (!avant) throw new NotFoundException('Laboratoire introuvable');
      // Un local ou un responsable déjà en place n'empêche pas de corriger le reste.
      if (apres.localId !== avant.localId) await this.verifierLocal(tx, apres.localId);
      if (apres.responsableId !== avant.responsableId) await this.verifierResponsable(tx, apres.responsableId);
      const { count } = await tx.laboratoire.updateMany({
        where: { id, version: dto.version },
        data: { ...apres, version: { increment: 1 } },
      });
      if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Laboratoire',
        entityId: id,
        actorId: user.id,
        details: { avant, apres },
      });
    });
    return this.detail(id, user);
  }

  /** Classes proposées pour une séance : le responsable n'a pas toujours accès au référentiel. */
  async listerClasses(
    query: ListClassesLaboratoiresQueryDto,
    user: Appelant,
  ): Promise<PaginatedClassesLaboratoiresDto> {
    if (!(await this.acces.resume(user)).consultation) {
      throw new ForbiddenException('Accès réservé aux laboratoires');
    }
    const where: Prisma.ClasseWhereInput = query.q
      ? {
          OR: [
            { codeClasse: { contains: query.q, mode: 'insensitive' } },
            { libelle: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {};
    const [data, total] = await Promise.all([
      this.prisma.classe.findMany({
        where,
        select: CLASSE_SELECT,
        orderBy: { codeClasse: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.classe.count({ where }),
    ]);
    return { data, meta: metaPagination(total, query.page, query.limit) };
  }

  // ── Équipements ───────────────────────────────────────────────────────────

  async listerEquipements(
    laboratoireId: string,
    query: ListEquipementsQueryDto,
    user: Appelant,
  ): Promise<PaginatedEquipementsDto> {
    await this.acces.exigerLecture(laboratoireId, user);
    const where: Prisma.EquipementLaboratoireWhereInput = {
      laboratoireId,
      quantite: query.etat === 'SORTI' ? 0 : { gt: 0 },
      ...(query.etat === 'EN_PANNE' ? { enPanne: { gt: 0 } } : {}),
      ...(query.q ? { designation: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [data, total] = await Promise.all([
      this.prisma.equipementLaboratoire.findMany({
        where,
        select: EQUIPEMENT_SELECT,
        orderBy: { designation: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.equipementLaboratoire.count({ where }),
    ]);
    return { data, meta: metaPagination(total, query.page, query.limit) };
  }

  async creerEquipement(laboratoireId: string, dto: CreerEquipementDto, user: Appelant): Promise<EquipementDto> {
    const donnees = this.donneesEquipement(dto);
    return this.prisma.$transaction(async (tx) => {
      await this.acces.exigerSaisie(tx, laboratoireId, user);
      await this.designationLibre(tx, laboratoireId, donnees.designation);
      const cree = await tx.equipementLaboratoire
        .create({ data: { laboratoireId, ...donnees }, select: EQUIPEMENT_SELECT })
        .catch((e: unknown) => this.doublon(e, 'Cet équipement figure déjà à l’inventaire'));
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'EquipementLaboratoire',
        entityId: cree.id,
        actorId: user.id,
        details: { laboratoireId, ...donnees },
      });
      return cree;
    });
  }

  async modifierEquipement(id: string, dto: ModifierEquipementDto, user: Appelant): Promise<EquipementDto> {
    const apres = this.donneesEquipement(dto);
    return this.prisma.$transaction(async (tx) => {
      const ligne = await tx.equipementLaboratoire.findUnique({
        where: { id },
        select: { laboratoireId: true, designation: true, quantite: true, enPanne: true, observations: true },
      });
      if (!ligne) throw new NotFoundException(EQUIPEMENT_INTROUVABLE);
      const { laboratoireId, ...avant } = ligne;
      await this.acces.exigerSaisie(tx, laboratoireId, user);
      await this.designationLibre(tx, laboratoireId, apres.designation, id);
      const { count } = await tx.equipementLaboratoire
        .updateMany({ where: { id, version: dto.version }, data: { ...apres, version: { increment: 1 } } })
        .catch((e: unknown) => this.doublon(e, 'Cet équipement figure déjà à l’inventaire'));
      if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'EquipementLaboratoire',
        entityId: id,
        actorId: user.id,
        details: { laboratoireId, avant, apres },
      });
      return tx.equipementLaboratoire.findUniqueOrThrow({ where: { id }, select: EQUIPEMENT_SELECT });
    });
  }

  // ── Bilan ─────────────────────────────────────────────────────────────────

  async bilan(id: string, { du, au }: BilanLaboratoireQueryDto, user: Appelant): Promise<BilanLaboratoireDto> {
    if (du > au) throw new BadRequestException('La fin de la période doit suivre son début');
    if (ecartJours(du, au) >= BILAN_MAX_JOURS) {
      throw new BadRequestException('Un bilan couvre une année au plus');
    }
    await this.acces.exigerLecture(id, user);
    const date = { gte: versDate(du), lte: versDate(au) };
    const enVigueur = { laboratoireId: id, date, annuleeLe: null } satisfies Prisma.SeanceTpWhereInput;
    const [parClasse, durees, mouvements, materiel] = await Promise.all([
      this.prisma.seanceTp.groupBy({ by: ['classeId'], where: enVigueur, _count: true, _sum: { effectif: true } }),
      this.prisma.seanceTp.aggregate({ where: enVigueur, _sum: { debut: true, fin: true } }),
      this.prisma.$queryRaw<
        Array<{ consommableId: string; entrees: Prisma.Decimal; seances: Prisma.Decimal; autres: Prisma.Decimal }>
      >`
        SELECT m."consommableId",
          COALESCE(SUM(m."quantite") FILTER (WHERE m."type" = 'ENTREE'), 0) AS "entrees",
          COALESCE(SUM(m."quantite") FILTER (WHERE m."seanceId" IS NOT NULL), 0) AS "seances",
          COALESCE(SUM(m."quantite") FILTER (WHERE m."type" = 'SORTIE' AND m."seanceId" IS NULL), 0) AS "autres"
        FROM "MouvementConsommable" m
        JOIN "ConsommableLaboratoire" c ON c."id" = m."consommableId"
        WHERE c."laboratoireId" = ${id} AND m."annuleLe" IS NULL
          AND m."date" BETWEEN ${date.gte}::date AND ${date.lte}::date
        GROUP BY m."consommableId", c."designation"
        ORDER BY c."designation"`,
      this.prisma.equipementLaboratoire.aggregate({
        where: { laboratoireId: id },
        _sum: { quantite: true, enPanne: true },
      }),
    ]);
    const retenus = mouvements.slice(0, BILAN_MAX_CONSOMMABLES);
    const [classes, consommables] = await Promise.all([
      this.prisma.classe.findMany({
        where: { id: { in: parClasse.flatMap((l) => l.classeId ?? []) } },
        select: CLASSE_SELECT,
      }),
      this.prisma.consommableLaboratoire.findMany({
        where: { id: { in: retenus.map((m) => m.consommableId) } },
        select: { id: true, designation: true, unite: true, stock: true },
      }),
    ]);
    const classe = new Map(classes.map((c) => [c.id, c]));
    const fiche = new Map(consommables.map((c) => [c.id, c]));
    const lignes = parClasse
      .map((l) => ({
        classe: l.classeId ? (classe.get(l.classeId) ?? null) : null,
        seances: l._count,
        participations: l._sum.effectif ?? 0,
      }))
      .sort((a, b) => b.seances - a.seances || b.participations - a.participations);
    const somme = (champ: 'seances' | 'participations') => lignes.reduce((t, l) => t + l[champ], 0);
    return {
      du,
      au,
      seances: somme('seances'),
      minutes: (durees._sum.fin ?? 0) - (durees._sum.debut ?? 0),
      participations: somme('participations'),
      parClasse: lignes,
      consommables: retenus.flatMap((m) => {
        const c = fiche.get(m.consommableId);
        return c
          ? [
              {
                id: c.id,
                designation: c.designation,
                unite: c.unite,
                entrees: m.entrees.toFixed(),
                seances: m.seances.toFixed(),
                autresSorties: m.autres.toFixed(),
                stock: c.stock.toFixed(),
              },
            ]
          : [];
      }),
      consommablesTotal: mouvements.length,
      equipementsQuantite: materiel._sum.quantite ?? 0,
      equipementsEnPanne: materiel._sum.enPanne ?? 0,
    };
  }

  // ── Outils ────────────────────────────────────────────────────────────────

  private donneesEquipement(dto: CreerEquipementDto) {
    if (dto.enPanne > dto.quantite) {
      throw new BadRequestException('Le nombre en panne dépasse la quantité');
    }
    return {
      designation: dto.designation,
      quantite: dto.quantite,
      enPanne: dto.enPanne,
      observations: dto.observations ?? null,
    };
  }

  /** « microscope » et « Microscope » sont le même matériel ; l'unicité en base départage deux envois simultanés. */
  private async designationLibre(tx: Tx, laboratoireId: string, designation: string, sauf?: string): Promise<void> {
    const autre = await tx.equipementLaboratoire.findFirst({
      where: {
        laboratoireId,
        designation: { equals: echapperLike(designation), mode: 'insensitive' },
        ...(sauf ? { id: { not: sauf } } : {}),
      },
      select: { quantite: true },
    });
    if (!autre) return;
    throw new ConflictException(
      autre.quantite > 0
        ? 'Cet équipement figure déjà à l’inventaire'
        : 'Cet équipement est sorti de l’inventaire : corriger sa quantité pour l’y remettre',
    );
  }

  private async verifierLocal(tx: Tx, localId: string | null): Promise<void> {
    if (!localId) return;
    const local = await tx.local.findUnique({ where: { id: localId }, select: { actif: true } });
    if (!local) throw new NotFoundException('Local introuvable');
    if (!local.actif) throw new UnprocessableEntityException('Local désactivé');
  }

  private async verifierResponsable(tx: Tx, responsableId: string | null): Promise<void> {
    if (!responsableId) return;
    const compte = await tx.utilisateur.findFirst({
      where: { id: responsableId, estActif: true, personnel: { actif: true } },
      select: { id: true },
    });
    if (!compte) {
      throw new UnprocessableEntityException('Le responsable doit être un membre actif du personnel');
    }
  }

  private doublon(erreur: unknown, message: string): never {
    if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
      throw new ConflictException(message);
    }
    throw erreur;
  }

  private versLaboratoire({ responsableId, ...l }: LigneLaboratoire, user: Appelant): LaboratoireDto {
    return { ...l, peutSaisir: this.acces.peutSaisir(user, { responsableId, actif: l.actif }) };
  }
}

/** L'égalité sans casse de Prisma passe par ILIKE : « % » et « _ » y sont des jokers. */
export const echapperLike = (texte: string): string => texte.replace(/[\\%_]/g, '\\$&');
