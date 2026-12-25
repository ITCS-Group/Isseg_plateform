import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ActionAuthentificationDiplome,
  Prisma,
  ResultatAuthentification,
  StatutAuthentification,
  StatutDiplome,
} from '@prisma/client';
import { metaPagination } from '../../academic/academic.helpers';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import {
  CONFIG_AUTHENTIFICATION_DIPLOMES,
  type ConfigAuthentificationDiplomes,
} from './authentification-diplomes.config';
import { champsDivergents, comparer, valeursDelivrees } from './comparaison';
import type {
  AuthentificationDetailDto,
  AuthentificationDto,
  CandidatDiplomeDto,
  ClasserAuthentificationDto,
  ComparaisonAuthentificationDto,
  ConclureAuthentificationDto,
  CreerAuthentificationDto,
  JoindreScanDto,
  ListAuthentificationsQueryDto,
  PaginatedAuthentificationsResponseDto,
  ResultatComparaisonDto,
} from './dto/authentification-diplomes.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;

/** Objet métier de l'audit et du scan (`FichierStocke.entity`). */
export const ENTITE_AUTHENTIFICATION = 'DemandeAuthentification';
/** Diplômes proposés quand le numéro lu ne correspond à rien. */
export const CANDIDATS_MAX = 10;

const OPTIONS_TX = { timeout: 10_000, maxWait: 5_000 };
const MESSAGE_INTROUVABLE = "Demande d'authentification introuvable";
const MESSAGE_DIPLOME_INTROUVABLE = 'Diplôme signé introuvable';
const MESSAGE_CONCURRENCE = 'La demande a été modifiée entre-temps : relire avant d’agir';

const SELECT_RESUME = {
  id: true,
  demandeur: true,
  numero: true,
  nom: true,
  prenom: true,
  statut: true,
  resultat: true,
  closeLe: true,
  version: true,
  createdAt: true,
} satisfies Prisma.DemandeAuthentificationSelect;

const SELECT_DETAIL = {
  ...SELECT_RESUME,
  contactDemandeur: true,
  referenceDemande: true,
  dateNaissance: true,
  intitule: true,
  mention: true,
  anneeUniversitaire: true,
  fichierId: true,
  fichier: { select: { sha256: true } },
  diplomeId: true,
  referenceArchive: true,
  motif: true,
  comparaison: true,
  journal: {
    select: { action: true, motif: true, acteurId: true, createdAt: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.DemandeAuthentificationSelect;

const SELECT_DIPLOME = {
  id: true,
  statut: true,
  annuleLe: true,
  donnees: true,
  document: { select: { numero: true, sha256: true, revoqueLe: true } },
} satisfies Prisma.DiplomeSelect;

type LigneDetail = Prisma.DemandeAuthentificationGetPayload<{ select: typeof SELECT_DETAIL }>;
type LigneDiplome = Prisma.DiplomeGetPayload<{ select: typeof SELECT_DIPLOME }>;

/**
 * Authentification des diplômes (chantier S-08).
 *
 * - Demande d'un tiers (employeur, établissement) enregistrée par la
 *   Scolarité : demandeur, et ce qui est LU sur le diplôme présenté ; scan
 *   facultatif, joint une fois et conservé comme preuve.
 * - Comparaison champ par champ avec le diplôme délivré (données figées à
 *   l'élaboration, S-05), retrouvé par le numéro lu ou choisi par l'agent. La
 *   plateforme signale les écarts ; seule une personne conclut.
 * - Conclusion définitive parmi les quatre catégories sourcées. Hors « faux »,
 *   le diplôme d'origine est désigné : celui de la plateforme, ou une
 *   référence au registre papier (diplômes antérieurs à la plateforme). La
 *   comparaison retenue est figée avec la conclusion.
 * - Un diplôme annulé, révoqué ou jamais délivré n'est jamais « authentique ».
 * - Verrou optimiste (`version`), journal et audit dans la même transaction ;
 *   ni l'identité lue ni le motif ne sont copiés dans l'audit.
 */
@Injectable()
export class AuthentificationDiplomesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    @Inject(CONFIG_AUTHENTIFICATION_DIPLOMES) private readonly config: ConfigAuthentificationDiplomes,
  ) {}

  /** Scan : rôles d'instruction et de lecture, une fois joint à la demande. */
  onModuleInit(): void {
    this.storage.enregistrerRegleAcces(ENTITE_AUTHENTIFICATION, async (utilisateur, fichier) => {
      if (!utilisateur.roles.some((role) => this.rolesLecture().includes(role))) return false;
      const demande = await this.prisma.demandeAuthentification.findUnique({
        where: { fichierId: fichier.id },
        select: { id: true },
      });
      return demande !== null && demande.id === fichier.entityId;
    });
  }

  rolesInstruction(): readonly string[] {
    return this.config.rolesInstruction;
  }

  /** Qui instruit consulte aussi. */
  rolesLecture(): readonly string[] {
    return [...new Set([...this.config.rolesLecture, ...this.config.rolesInstruction])];
  }

  // ── Demande ──────────────────────────────────────────────────────────────

  async creer(dto: CreerAuthentificationDto, user: Appelant): Promise<AuthentificationDetailDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const cree = await tx.demandeAuthentification.create({
        data: {
          demandeur: dto.demandeur,
          contactDemandeur: dto.contactDemandeur ?? null,
          referenceDemande: dto.referenceDemande ?? null,
          numero: dto.numero ?? null,
          nom: dto.nom,
          prenom: dto.prenom,
          dateNaissance: dto.dateNaissance ? new Date(`${dto.dateNaissance}T00:00:00Z`) : null,
          intitule: dto.intitule,
          mention: dto.mention ?? null,
          anneeUniversitaire: dto.anneeUniversitaire ?? null,
          journal: { create: { action: ActionAuthentificationDiplome.DEPOT, acteurId: user.id } },
        },
        select: { id: true },
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: ENTITE_AUTHENTIFICATION,
        entityId: cree.id,
        actorId: user.id,
        details: { numeroLu: dto.numero ?? null },
      });
      return cree.id;
    }, OPTIONS_TX);
    return this.detail(id);
  }

  /** Scan déposé par `POST /fichiers` (B-04) pour cette demande, par le compte qui le joint. */
  async joindreScan(id: string, dto: JoindreScanDto, user: Appelant): Promise<AuthentificationDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version);
      if (actuel.fichierId) throw new ConflictException('Un scan est déjà joint à cette demande');
      const fichier = await tx.fichierStocke.findUnique({
        where: { id: dto.fichierId },
        select: { deposeParId: true, entity: true, entityId: true },
      });
      if (!fichier || fichier.deposeParId !== user.id) {
        throw new NotFoundException('Fichier introuvable parmi vos dépôts');
      }
      if (fichier.entity !== ENTITE_AUTHENTIFICATION || fichier.entityId !== id) {
        throw new UnprocessableEntityException(
          `Le fichier doit être déposé pour cette demande (entity=${ENTITE_AUTHENTIFICATION}, entityId=identifiant de la demande)`,
        );
      }
      await this.mettreAJour(tx, id, dto.version, { fichierId: dto.fichierId });
      await this.tracer(tx, id, ActionAuthentificationDiplome.SCAN, user.id, null, {
        fichierId: dto.fichierId,
      });
    }, OPTIONS_TX);
    return this.detail(id);
  }

  // ── Comparaison ──────────────────────────────────────────────────────────

  /** Comparaison avec le diplôme choisi, ou celui du numéro lu ; candidats de même nom sinon. */
  async comparaison(
    id: string,
    diplomeId: string | undefined,
    user: Appelant,
  ): Promise<ComparaisonAuthentificationDto> {
    const demande = await this.prisma.demandeAuthentification.findUnique({
      where: { id },
      select: SELECT_DETAIL,
    });
    if (!demande) throw new NotFoundException(MESSAGE_INTROUVABLE);
    const diplome = diplomeId
      ? await this.diplomeSigne(this.prisma, diplomeId)
      : await this.diplomeDuNumero(demande.numero);
    const resultat: ComparaisonAuthentificationDto = diplome
      ? { comparaison: this.comparer(demande, diplome), candidats: [] }
      : { comparaison: null, candidats: await this.candidats(demande) };
    // Données d'un diplômé montrées à l'agent : la consultation est tracée.
    await this.audit.recordConsultation(this.prisma, {
      entity: ENTITE_AUTHENTIFICATION,
      entityId: id,
      actorId: user.id,
      details: {
        objet: 'comparaison',
        diplomeId: diplome?.id ?? null,
        candidats: resultat.candidats.map((c) => c.diplomeId),
      },
    });
    return resultat;
  }

  // ── Clôture ──────────────────────────────────────────────────────────────

  async conclure(
    id: string,
    dto: ConclureAuthentificationDto,
    user: Appelant,
  ): Promise<AuthentificationDetailDto> {
    const { resultat } = dto;
    if (dto.diplomeId && dto.referenceArchive) {
      throw new UnprocessableEntityException(
        'Désigner le diplôme de la plateforme ou la référence au registre papier, pas les deux',
      );
    }
    if (resultat !== ResultatAuthentification.FAUX && !dto.diplomeId && !dto.referenceArchive) {
      throw new UnprocessableEntityException(
        `Résultat ${resultat} : désigner le diplôme d'origine (diplomeId, ou referenceArchive au registre papier)`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version);
      const diplome = dto.diplomeId ? await this.diplomeSigne(tx, dto.diplomeId) : null;
      const comparaison = diplome ? this.comparer(actuel, diplome) : null;
      const ecarts = comparaison ? champsDivergents(comparaison.champs) : [];
      if (resultat === ResultatAuthentification.AUTHENTIQUE && comparaison) {
        if (comparaison.revoqueLe) {
          throw new UnprocessableEntityException(
            `Le diplôme ${comparaison.numero} est annulé ou révoqué : il ne peut pas être déclaré authentique ` +
              '(classer la demande sans suite en indiquant l’annulation)',
          );
        }
        if (comparaison.statutDiplome !== StatutDiplome.DELIVRE) {
          throw new UnprocessableEntityException(
            `Le diplôme ${comparaison.numero} n'a pas été délivré : il ne peut pas être déclaré authentique`,
          );
        }
      }
      if (!dto.motif && (resultat !== ResultatAuthentification.AUTHENTIQUE || ecarts.length > 0)) {
        throw new UnprocessableEntityException(
          ecarts.length > 0
            ? `Motif obligatoire : écarts constatés (${ecarts.join(', ')})`
            : `Motif obligatoire pour le résultat ${resultat}`,
        );
      }
      await this.mettreAJour(tx, id, dto.version, {
        statut: StatutAuthentification.CONCLUE,
        resultat,
        diplomeId: diplome?.id ?? null,
        referenceArchive: dto.referenceArchive ?? null,
        comparaison: comparaison ? (comparaison as unknown as Prisma.InputJsonObject) : Prisma.DbNull,
        motif: dto.motif ?? null,
        closeLe: new Date(),
        closeParId: user.id,
      });
      await this.tracer(tx, id, ActionAuthentificationDiplome.CONCLUSION, user.id, dto.motif ?? null, {
        resultat,
        diplomeId: diplome?.id ?? null,
        ecarts,
      });
    }, OPTIONS_TX);
    return this.detail(id);
  }

  /** Clôture sans résultat : demande retirée, inexploitable, diplôme annulé… */
  async classer(
    id: string,
    dto: ClasserAuthentificationDto,
    user: Appelant,
  ): Promise<AuthentificationDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.charger(tx, id, dto.version);
      await this.mettreAJour(tx, id, dto.version, {
        statut: StatutAuthentification.SANS_SUITE,
        motif: dto.motif,
        closeLe: new Date(),
        closeParId: user.id,
      });
      await this.tracer(tx, id, ActionAuthentificationDiplome.CLASSEMENT, user.id, dto.motif, {});
    }, OPTIONS_TX);
    return this.detail(id);
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  async lister(query: ListAuthentificationsQueryDto): Promise<PaginatedAuthentificationsResponseDto> {
    const where: Prisma.DemandeAuthentificationWhereInput = {
      statut: query.statut,
      resultat: query.resultat,
    };
    if (query.q) {
      const contient = { contains: query.q, mode: 'insensitive' as const };
      where.OR = [{ demandeur: contient }, { nom: contient }, { prenom: contient }, { numero: contient }];
    }
    const { page, limit } = query;
    const [data, total]: [AuthentificationDto[], number] = await Promise.all([
      this.prisma.demandeAuthentification.findMany({
        where,
        select: SELECT_RESUME,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.demandeAuthentification.count({ where }),
    ]);
    return { data, meta: metaPagination(total, page, limit) };
  }

  async detail(id: string): Promise<AuthentificationDetailDto> {
    const ligne = await this.prisma.demandeAuthentification.findUnique({
      where: { id },
      select: SELECT_DETAIL,
    });
    if (!ligne) throw new NotFoundException(MESSAGE_INTROUVABLE);
    const { fichier: _fichier, dateNaissance, comparaison, ...reste } = ligne;
    return {
      ...reste,
      dateNaissance: dateIso(dateNaissance),
      comparaison: comparaison as unknown as ResultatComparaisonDto | null,
    };
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  /** Diplôme portant un numéro : signé par la direction, délivré ou annulé. */
  private async diplomeSigne(client: Tx, id: string): Promise<LigneDiplome> {
    const diplome = await client.diplome.findFirst({
      where: { id, documentId: { not: null } },
      select: SELECT_DIPLOME,
    });
    if (!diplome) throw new NotFoundException(MESSAGE_DIPLOME_INTROUVABLE);
    return diplome;
  }

  private async diplomeDuNumero(numero: string | null): Promise<LigneDiplome | null> {
    if (!numero) return null;
    return this.prisma.diplome.findFirst({ where: { document: { is: { numero } } }, select: SELECT_DIPLOME });
  }

  private async candidats(demande: LigneDetail): Promise<CandidatDiplomeDto[]> {
    const lignes = await this.prisma.diplome.findMany({
      where: {
        documentId: { not: null },
        etudiant: {
          utilisateur: {
            nom: { equals: demande.nom, mode: 'insensitive' },
            prenom: { equals: demande.prenom, mode: 'insensitive' },
          },
        },
      },
      select: {
        id: true,
        intitule: true,
        annee: { select: { libelle: true } },
        document: { select: { numero: true } },
        etudiant: { select: { utilisateur: { select: { nom: true, prenom: true } } } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: CANDIDATS_MAX,
    });
    return lignes.map((d) => ({
      diplomeId: d.id,
      numero: d.document?.numero ?? null,
      nom: d.etudiant.utilisateur.nom,
      prenom: d.etudiant.utilisateur.prenom,
      intitule: d.intitule,
      anneeLibelle: d.annee.libelle,
    }));
  }

  private comparer(demande: LigneDetail, diplome: LigneDiplome): ResultatComparaisonDto {
    const numero = diplome.document?.numero ?? null;
    const scan = demande.fichier?.sha256;
    const archive = diplome.document?.sha256;
    return {
      diplomeId: diplome.id,
      numero,
      statutDiplome: diplome.statut,
      revoqueLe: diplome.document?.revoqueLe ?? diplome.annuleLe,
      champs: comparer(
        {
          numero: demande.numero,
          nom: demande.nom,
          prenom: demande.prenom,
          dateNaissance: dateIso(demande.dateNaissance),
          intitule: demande.intitule,
          mention: demande.mention,
          anneeUniversitaire: demande.anneeUniversitaire,
        },
        valeursDelivrees(numero, diplome.donnees),
      ),
      fichierIdentique: scan && archive ? scan === archive : null,
    };
  }

  private async charger(tx: Tx, id: string, version: number): Promise<LigneDetail> {
    const ligne = await tx.demandeAuthentification.findUnique({ where: { id }, select: SELECT_DETAIL });
    if (!ligne) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (ligne.statut !== StatutAuthentification.DEPOSEE) {
      throw new ConflictException(`La demande est close (statut ${ligne.statut})`);
    }
    if (ligne.version !== version) throw new ConflictException(MESSAGE_CONCURRENCE);
    return ligne;
  }

  private async mettreAJour(
    tx: Tx,
    id: string,
    version: number,
    data: Prisma.DemandeAuthentificationUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.demandeAuthentification.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 0) throw new ConflictException(MESSAGE_CONCURRENCE);
  }

  private async tracer(
    tx: Tx,
    id: string,
    action: ActionAuthentificationDiplome,
    acteurId: string,
    motif: string | null,
    details: Record<string, unknown>,
  ): Promise<void> {
    await tx.journalAuthentification.create({ data: { demandeId: id, action, acteurId, motif } });
    await this.audit.record(tx, {
      action: 'UPDATE',
      entity: ENTITE_AUTHENTIFICATION,
      entityId: id,
      actorId: acteurId,
      details: { operation: action, ...details },
    });
  }
}

function dateIso(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}
