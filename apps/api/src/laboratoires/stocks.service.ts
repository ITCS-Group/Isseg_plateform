import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CategorieNotification, Prisma, TypeMouvementConsommable } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { versIso } from '../emploi-du-temps/horaires';
import { NotificationsService } from '../notifications/notifications.service';
import { AccesService } from './acces.service';
import type {
  AnnulerDto,
  ConsommableDto,
  CreerConsommableDto,
  ListConsommablesQueryDto,
  ListMouvementsQueryDto,
  ModifierConsommableDto,
  MouvementDto,
  MouvementEtStockDto,
  PaginatedConsommablesDto,
  PaginatedMouvementsDto,
  SaisirMouvementDto,
} from './dto/laboratoires.dto';
import type { Appelant } from './laboratoires.config';
import { echapperLike, MESSAGE_VERSION } from './laboratoires.service';
import {
  CLE_DEJA_UTILISEE,
  dateConstatee,
  filtrePeriode,
  OPTIONS_TX,
  quantitePositive,
  sansDoublon,
} from './saisie';

type Tx = Prisma.TransactionClient;

const CONSOMMABLE_INTROUVABLE = 'Consommable introuvable';
const MOUVEMENT_INTROUVABLE = 'Mouvement introuvable';
const DESIGNATION_PRISE = 'Ce consommable existe déjà dans ce laboratoire';

const CONSOMMABLE_SELECT = {
  id: true,
  laboratoireId: true,
  designation: true,
  unite: true,
  seuilAlerte: true,
  stock: true,
  version: true,
} satisfies Prisma.ConsommableLaboratoireSelect;

const MOUVEMENT_SELECT = {
  id: true,
  type: true,
  date: true,
  quantite: true,
  motif: true,
  annuleLe: true,
  motifAnnulation: true,
  seance: { select: { id: true, intitule: true } },
} satisfies Prisma.MouvementConsommableSelect;

const versConsommable = (
  c: Prisma.ConsommableLaboratoireGetPayload<{ select: typeof CONSOMMABLE_SELECT }>,
): ConsommableDto => ({
  ...c,
  seuilAlerte: c.seuilAlerte?.toFixed() ?? null,
  stock: c.stock.toFixed(),
  sousSeuil: c.seuilAlerte !== null && c.stock.lte(c.seuilAlerte),
});

const versMouvement = (
  m: Prisma.MouvementConsommableGetPayload<{ select: typeof MOUVEMENT_SELECT }>,
): MouvementDto => ({ ...m, date: versIso(m.date), quantite: m.quantite.toFixed() });

/**
 * Consommables et stock. Le stock est la somme des mouvements en vigueur : il
 * ne se saisit jamais et change seulement sous le verrou de sa ligne, dans la
 * transaction du mouvement. Il ne devient jamais négatif.
 */
@Injectable()
export class StocksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly acces: AccesService,
  ) {}

  // ── Consommables ──────────────────────────────────────────────────────────

  async lister(
    laboratoireId: string,
    query: ListConsommablesQueryDto,
    user: Appelant,
  ): Promise<PaginatedConsommablesDto> {
    await this.acces.exigerLecture(laboratoireId, user);
    const where: Prisma.ConsommableLaboratoireWhereInput = {
      laboratoireId,
      ...(query.sousSeuil ? { stock: { lte: this.prisma.consommableLaboratoire.fields.seuilAlerte } } : {}),
      ...(query.q ? { designation: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.consommableLaboratoire.findMany({
        where,
        select: CONSOMMABLE_SELECT,
        orderBy: { designation: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.consommableLaboratoire.count({ where }),
    ]);
    return { data: rows.map(versConsommable), meta: metaPagination(total, query.page, query.limit) };
  }

  async detail(id: string, user: Appelant): Promise<ConsommableDto> {
    const consommable = await this.prisma.consommableLaboratoire.findUnique({
      where: { id },
      select: CONSOMMABLE_SELECT,
    });
    if (!consommable) throw new NotFoundException(CONSOMMABLE_INTROUVABLE);
    await this.acces.exigerLecture(consommable.laboratoireId, user);
    return versConsommable(consommable);
  }

  async creer(laboratoireId: string, dto: CreerConsommableDto, user: Appelant): Promise<ConsommableDto> {
    const donnees = this.donnees(dto);
    return this.prisma.$transaction(async (tx) => {
      await this.acces.exigerSaisie(tx, laboratoireId, user);
      await this.designationLibre(tx, laboratoireId, donnees.designation);
      const cree = await tx.consommableLaboratoire
        .create({ data: { laboratoireId, ...donnees }, select: CONSOMMABLE_SELECT })
        .catch(designationPrise);
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'ConsommableLaboratoire',
        entityId: cree.id,
        actorId: user.id,
        details: { laboratoireId, ...this.resume(donnees) },
      });
      return versConsommable(cree);
    });
  }

  async modifier(id: string, dto: ModifierConsommableDto, user: Appelant): Promise<ConsommableDto> {
    const apres = this.donnees(dto);
    return this.prisma.$transaction(async (tx) => {
      const avant = await this.verrouiller(tx, id);
      await this.acces.exigerSaisie(tx, avant.laboratoireId, user);
      if (avant.version !== dto.version) throw new ConflictException(MESSAGE_VERSION);
      if (avant.unite !== apres.unite && (await tx.mouvementConsommable.count({ where: { consommableId: id }, take: 1 }))) {
        throw new UnprocessableEntityException(
          'L’unité ne change plus après un mouvement : les quantités déjà saisies perdraient leur sens',
        );
      }
      await this.designationLibre(tx, avant.laboratoireId, apres.designation, id);
      const modifie = await tx.consommableLaboratoire
        .update({ where: { id }, data: { ...apres, version: { increment: 1 } }, select: CONSOMMABLE_SELECT })
        .catch(designationPrise);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'ConsommableLaboratoire',
        entityId: id,
        actorId: user.id,
        details: { laboratoireId: avant.laboratoireId, avant: this.resume(avant), apres: this.resume(apres) },
      });
      return versConsommable(modifie);
    }, OPTIONS_TX);
  }

  // ── Mouvements ────────────────────────────────────────────────────────────

  async listerMouvements(id: string, query: ListMouvementsQueryDto, user: Appelant): Promise<PaginatedMouvementsDto> {
    await this.detail(id, user);
    const where: Prisma.MouvementConsommableWhereInput = {
      consommableId: id,
      ...filtrePeriode(query.du, query.au),
      ...(query.inclureAnnules === 'true' ? {} : { annuleLe: null }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.mouvementConsommable.findMany({
        where,
        select: MOUVEMENT_SELECT,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.mouvementConsommable.count({ where }),
    ]);
    return { data: rows.map(versMouvement), meta: metaPagination(total, query.page, query.limit) };
  }

  /** Entrée, ou sortie hors séance (perte, casse, péremption). */
  async saisir(id: string, dto: SaisirMouvementDto, user: Appelant): Promise<MouvementEtStockDto> {
    const date = dateConstatee(dto.date);
    const quantite = quantitePositive(dto.quantite);
    const sortie = dto.type === TypeMouvementConsommable.SORTIE;
    if (sortie && !dto.motif) throw new BadRequestException('Le motif d’une sortie est obligatoire');

    return sansDoublon(
      dto.cleIdempotence,
      (cle) => this.rejouer(cle, id, user),
      () =>
        this.prisma.$transaction(async (tx) => {
          const avant = await this.verrouiller(tx, id);
          await this.acces.exigerSaisie(tx, avant.laboratoireId, user);
          const mouvement = await tx.mouvementConsommable.create({
            data: {
              consommableId: id,
              type: dto.type,
              date,
              quantite,
              motif: dto.motif ?? null,
              saisiParId: user.id,
              cleIdempotence: dto.cleIdempotence ?? null,
            },
            select: MOUVEMENT_SELECT,
          });
          await this.audit.record(tx, {
            action: 'CREATE',
            entity: 'MouvementConsommable',
            entityId: mouvement.id,
            actorId: user.id,
            details: { consommableId: id, type: dto.type, date: dto.date, quantite: quantite.toFixed() },
          });
          const consommable = await this.appliquer(tx, avant, sortie ? quantite.neg() : quantite, user);
          return { mouvement: versMouvement(mouvement), consommable };
        }, OPTIONS_TX),
    );
  }

  async annuler(mouvementId: string, dto: AnnulerDto, user: Appelant): Promise<MouvementEtStockDto> {
    return this.prisma.$transaction(async (tx) => {
      const vise = await tx.mouvementConsommable.findUnique({
        where: { id: mouvementId },
        select: { consommableId: true },
      });
      if (!vise) throw new NotFoundException(MOUVEMENT_INTROUVABLE);
      const avant = await this.verrouiller(tx, vise.consommableId);
      await this.acces.exigerSaisie(tx, avant.laboratoireId, user);
      const mouvement = await tx.mouvementConsommable.findUniqueOrThrow({
        where: { id: mouvementId },
        select: { type: true, quantite: true, seanceId: true, annuleLe: true },
      });
      if (mouvement.annuleLe) throw new ConflictException('Mouvement déjà annulé');
      if (mouvement.seanceId) {
        throw new UnprocessableEntityException('Cette sortie vient d’une séance : annuler la séance');
      }
      const annule = await tx.mouvementConsommable.update({
        where: { id: mouvementId },
        data: { annuleLe: new Date(), annuleParId: user.id, motifAnnulation: dto.motif },
        select: MOUVEMENT_SELECT,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'MouvementConsommable',
        entityId: mouvementId,
        actorId: user.id,
        details: { annulation: true, consommableId: vise.consommableId, motif: dto.motif },
      });
      const entree = mouvement.type === TypeMouvementConsommable.ENTREE;
      const consommable = await this.appliquer(
        tx,
        avant,
        entree ? mouvement.quantite.neg() : mouvement.quantite,
        user,
      );
      return { mouvement: versMouvement(annule), consommable };
    }, OPTIONS_TX);
  }

  // ── Communs aux mouvements et aux séances ─────────────────────────────────

  /** Verrouille des consommables, toujours dans l'ordre des identifiants (pas d'interblocage). */
  async verrouillerTous(tx: Tx, ids: string[]) {
    if (ids.length === 0) return [];
    await tx.$queryRaw`
      SELECT "id" FROM "ConsommableLaboratoire" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`;
    return tx.consommableLaboratoire.findMany({ where: { id: { in: ids } }, select: CONSOMMABLE_SELECT });
  }

  /**
   * Ajoute `variation` au stock d'une ligne déjà verrouillée. Le responsable est
   * prévenu quand le stock vient de passer au seuil, pas à chaque sortie.
   */
  async appliquer(
    tx: Tx,
    avant: Prisma.ConsommableLaboratoireGetPayload<{ select: typeof CONSOMMABLE_SELECT }>,
    variation: Prisma.Decimal,
    user: Appelant,
  ): Promise<ConsommableDto> {
    const stock = avant.stock.add(variation);
    if (stock.lt(0)) {
      throw new UnprocessableEntityException(
        `Stock insuffisant pour « ${avant.designation} » : ${avant.stock.toFixed()} ${avant.unite} disponible(s)`,
      );
    }
    const apres = await tx.consommableLaboratoire.update({
      where: { id: avant.id },
      data: { stock },
      select: CONSOMMABLE_SELECT,
    });
    if (avant.seuilAlerte && avant.stock.gt(avant.seuilAlerte) && stock.lte(avant.seuilAlerte)) {
      await this.alerter(tx, apres, user);
    }
    return versConsommable(apres);
  }

  private async alerter(
    tx: Tx,
    c: Prisma.ConsommableLaboratoireGetPayload<{ select: typeof CONSOMMABLE_SELECT }>,
    user: Appelant,
  ): Promise<void> {
    const { libelle, responsableId } = await tx.laboratoire.findUniqueOrThrow({
      where: { id: c.laboratoireId },
      select: { libelle: true, responsableId: true },
    });
    // Celui qui saisit voit déjà le stock restant à l'écran.
    if (!responsableId || responsableId === user.id) return;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: [responsableId],
        categorie: CategorieNotification.SYSTEME,
        titre: `Stock bas : ${c.designation}`,
        message: `${libelle} : il reste ${c.stock.toFixed()} ${c.unite} de « ${c.designation} ».`,
        lien: `/laboratoires/${c.laboratoireId}`,
        entity: 'ConsommableLaboratoire',
        entityId: c.id,
      },
      user.id,
    );
  }

  private async verrouiller(tx: Tx, id: string) {
    const [consommable] = await this.verrouillerTous(tx, [id]);
    if (!consommable) throw new NotFoundException(CONSOMMABLE_INTROUVABLE);
    return consommable;
  }

  private async rejouer(cle: string, consommableId: string, user: Appelant): Promise<MouvementEtStockDto | null> {
    const mouvement = await this.prisma.mouvementConsommable.findUnique({
      where: { cleIdempotence: cle },
      select: { ...MOUVEMENT_SELECT, consommableId: true, saisiParId: true },
    });
    if (!mouvement) return null;
    const { consommableId: origine, saisiParId, ...reste } = mouvement;
    if (saisiParId !== user.id || origine !== consommableId) throw new ConflictException(CLE_DEJA_UTILISEE);
    return { mouvement: versMouvement(reste), consommable: await this.detail(consommableId, user) };
  }

  private donnees(dto: CreerConsommableDto) {
    return {
      designation: dto.designation,
      unite: dto.unite,
      seuilAlerte: dto.seuilAlerte ? quantitePositive(dto.seuilAlerte) : null,
    };
  }

  private resume(c: { designation: string; unite: string; seuilAlerte: Prisma.Decimal | null }) {
    return { designation: c.designation, unite: c.unite, seuilAlerte: c.seuilAlerte?.toFixed() ?? null };
  }

  private async designationLibre(tx: Tx, laboratoireId: string, designation: string, sauf?: string): Promise<void> {
    const autre = await tx.consommableLaboratoire.findFirst({
      where: {
        laboratoireId,
        designation: { equals: echapperLike(designation), mode: 'insensitive' },
        ...(sauf ? { id: { not: sauf } } : {}),
      },
      select: { id: true },
    });
    if (autre) throw new ConflictException(DESIGNATION_PRISE);
  }
}

function designationPrise(erreur: unknown): never {
  if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
    throw new ConflictException(DESIGNATION_PRISE);
  }
  throw erreur;
}
