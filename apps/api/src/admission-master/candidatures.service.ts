import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ActionCandidature, Prisma, StatutCandidature } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { versDate, versIso } from '../emploi-du-temps/horaires';
import { StorageService } from '../storage/storage.service';
import { CONFIG_ADMISSION_MASTER, type ConfigAdmissionMaster } from './admission-master.config';
import { rolesLecture } from './admission-master.guards';
import { CAMPAGNE_SELECT, versCampagne } from './campagnes.service';
import type {
  CandidatureDetailDto,
  CreerCandidatureDto,
  DeciderCandidatureDto,
  ListCandidaturesQueryDto,
  ModifierCandidatureDto,
  PaginatedCandidaturesDto,
  RecevabiliteDto,
  RecevoirPieceDto,
  RetirerCandidatureDto,
  SaisirNotesDto,
} from './dto/admission-master.dto';
import { calculerMoyenne, cleCandidat, DEPARTS, type Etape } from './selection';

type Tx = Prisma.TransactionClient;

/** Objet métier de l'audit et des scans (`FichierStocke.entity`). */
export const ENTITE_CANDIDATURE = 'CandidatureMaster';
const INTROUVABLE = 'Candidature introuvable';

const DETAIL_SELECT = {
  id: true,
  campagneId: true,
  nom: true,
  prenom: true,
  dateNaissance: true,
  telephone: true,
  email: true,
  diplome: true,
  etablissement: true,
  fraisAcceptesLe: true,
  referencePaiement: true,
  statut: true,
  noteEcrit: true,
  noteOral: true,
  moyenne: true,
  motif: true,
  version: true,
  createdAt: true,
  campagne: {
    select: {
      ...CAMPAGNE_SELECT,
      pieces: { select: { id: true, libelle: true, obligatoire: true }, orderBy: { ordre: 'asc' } },
    },
  },
  pieces: { select: { pieceId: true, fichierId: true, recueLe: true } },
} satisfies Prisma.CandidatureMasterSelect;

type Ligne = Prisma.CandidatureMasterGetPayload<{ select: typeof DETAIL_SELECT }>;

const nombre = (valeur: Prisma.Decimal | null): number | null => (valeur === null ? null : Number(valeur));

const libelleStatut = (statut: StatutCandidature) => statut.toLowerCase().replace(/_/g, ' ');

/** Ce qui empêche de déclarer le dossier recevable, dit en clair. */
function manques(c: Ligne): string[] {
  const recues = new Set(c.pieces.map((p) => p.pieceId));
  const pieces = c.campagne.pieces.filter((p) => p.obligatoire && !recues.has(p.id)).map((p) => p.libelle);
  if (c.campagne.fraisDossier !== null) {
    if (!c.fraisAcceptesLe) pieces.push('Accord du candidat sur les frais non remboursables');
    if (!c.referencePaiement) pieces.push('Reçu des frais de dossier');
  }
  return pieces;
}

/**
 * Candidatures en master : dépôt, pièces, recevabilité, notes, décision.
 *
 * - Une personne ne candidate qu'une fois par campagne (clé d'unicité).
 * - Chaque étape contrôle la version lue et le statut de départ, puis écrit le
 *   journal et l'audit dans la même transaction. L'audit ne recopie ni
 *   l'identité du candidat ni les motifs.
 * - Une admission se décide sous le verrou de la campagne : deux décisions
 *   simultanées ne dépassent jamais le nombre de places.
 */
@Injectable()
export class CandidaturesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    @Inject(CONFIG_ADMISSION_MASTER) private readonly config: ConfigAdmissionMaster,
  ) {}

  /** Scans : les rôles de lecture, une fois le fichier rattaché à une pièce. */
  onModuleInit(): void {
    this.storage.enregistrerRegleAcces(ENTITE_CANDIDATURE, async (utilisateur, fichier) => {
      if (!utilisateur.roles.some((role) => rolesLecture(this.config).includes(role))) return false;
      const piece = await this.prisma.pieceCandidature.findUnique({
        where: { fichierId: fichier.id },
        select: { candidatureId: true },
      });
      return piece !== null && piece.candidatureId === fichier.entityId;
    });
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  async lister(campagneId: string, query: ListCandidaturesQueryDto): Promise<PaginatedCandidaturesDto> {
    const contient = query.q ? { contains: query.q, mode: 'insensitive' as const } : undefined;
    const where: Prisma.CandidatureMasterWhereInput = {
      campagneId,
      statut: query.statut,
      ...(contient && { OR: [{ nom: contient }, { prenom: contient }] }),
    };
    const parNom: Prisma.CandidatureMasterOrderByWithRelationInput[] = [{ nom: 'asc' }, { prenom: 'asc' }, { id: 'asc' }];
    const [rows, total] = await Promise.all([
      this.prisma.candidatureMaster.findMany({
        where,
        select: { id: true, nom: true, prenom: true, statut: true, moyenne: true, createdAt: true },
        orderBy: query.tri === 'moyenne' ? [{ moyenne: { sort: 'desc', nulls: 'last' } }, ...parNom] : parNom,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.candidatureMaster.count({ where }),
    ]);
    return {
      data: rows.map((c) => ({ ...c, moyenne: nombre(c.moyenne) })),
      meta: metaPagination(total, query.page, query.limit),
    };
  }

  async detail(id: string): Promise<CandidatureDetailDto> {
    const [ligne, journal] = await Promise.all([
      this.prisma.candidatureMaster.findUnique({ where: { id }, select: DETAIL_SELECT }),
      this.prisma.journalCandidature.findMany({
        where: { candidatureId: id },
        select: {
          action: true,
          statut: true,
          motif: true,
          createdAt: true,
          acteur: { select: { nom: true, prenom: true } },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);
    if (!ligne) throw new NotFoundException(INTROUVABLE);
    const { campagneId: _campagneId, campagne, pieces, dateNaissance, ...reste } = ligne;
    const { pieces: demandees, ...entete } = campagne;
    const recues = new Map(pieces.map((p) => [p.pieceId, p]));
    return {
      ...reste,
      dateNaissance: versIso(dateNaissance),
      noteEcrit: nombre(ligne.noteEcrit),
      noteOral: nombre(ligne.noteOral),
      moyenne: nombre(ligne.moyenne),
      campagne: versCampagne(entete),
      pieces: demandees.map((p) => ({
        ...p,
        recueLe: recues.get(p.id)?.recueLe ?? null,
        fichierId: recues.get(p.id)?.fichierId ?? null,
      })),
      manques: manques(ligne),
      journal,
    };
  }

  // ── Dossier ──────────────────────────────────────────────────────────────

  async creer(campagneId: string, dto: CreerCandidatureDto, acteurId: string): Promise<CandidatureDetailDto> {
    const id = await this.prisma.$transaction(async (tx) => {
      const campagne = await tx.campagneAdmission.findUnique({
        where: { id: campagneId },
        select: { dateLimite: true, fraisDossier: true },
      });
      if (!campagne) throw new NotFoundException("Campagne d'admission introuvable");
      const limite = versIso(campagne.dateLimite);
      if (versIso(new Date()) > limite) {
        throw new UnprocessableEntityException(
          `Les dépôts sont clos depuis le ${limite.split('-').reverse().join('/')} : reculer la date limite pour en accepter d'autres`,
        );
      }
      if (campagne.fraisDossier !== null && !dto.fraisAcceptes) {
        throw new UnprocessableEntityException(
          'Le candidat doit accepter que les frais de dossier ne soient pas remboursés',
        );
      }
      const donnees = this.identite(dto);
      await this.exigerUnique(tx, campagneId, donnees.cleCandidat);
      const { id: cree } = await tx.candidatureMaster.create({
        data: {
          ...donnees,
          campagneId,
          fraisAcceptesLe: campagne.fraisDossier !== null ? new Date() : null,
          journal: { create: { action: ActionCandidature.DEPOT, statut: StatutCandidature.DEPOSEE, acteurId } },
        },
        select: { id: true },
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: ENTITE_CANDIDATURE,
        entityId: cree,
        actorId: acteurId,
        details: { campagneId, fraisAcceptes: campagne.fraisDossier !== null },
      });
      return cree;
    });
    return this.detail(id);
  }

  async modifier(id: string, dto: ModifierCandidatureDto, acteurId: string): Promise<CandidatureDetailDto> {
    return this.etape(id, dto.version, 'MODIFICATION', acteurId, async (tx, actuelle) => {
      const donnees = this.identite(dto);
      await this.exigerUnique(tx, actuelle.campagneId, donnees.cleCandidat, id);
      // Accord donné après coup : daté une fois, jamais effacé ni redaté.
      const accord = dto.fraisAcceptes && actuelle.campagne.fraisDossier !== null && !actuelle.fraisAcceptesLe;
      return {
        data: { ...donnees, ...(accord && { fraisAcceptesLe: new Date() }) },
        action: ActionCandidature.MODIFICATION,
        details: accord ? { fraisAcceptes: true } : undefined,
      };
    });
  }

  async recevoirPiece(id: string, dto: RecevoirPieceDto, acteurId: string): Promise<CandidatureDetailDto> {
    return this.etape(id, dto.version, 'MODIFICATION', acteurId, async (tx, actuelle) => {
      const piece = actuelle.campagne.pieces.find((p) => p.id === dto.pieceId);
      if (!piece) throw new UnprocessableEntityException("Cette pièce n'est pas demandée par la campagne");
      if (actuelle.pieces.some((p) => p.pieceId === piece.id)) {
        throw new ConflictException(`« ${piece.libelle} » est déjà reçue`);
      }
      if (dto.fichierId) await this.verifierScan(tx, id, dto.fichierId, acteurId);
      await tx.pieceCandidature.create({
        data: { candidatureId: id, pieceId: piece.id, fichierId: dto.fichierId ?? null, recueParId: acteurId },
      });
      return {
        data: {},
        action: ActionCandidature.PIECE_RECUE,
        motif: piece.libelle,
        details: { pieceId: piece.id, fichierId: dto.fichierId ?? null },
      };
    });
  }

  /** Pièce constatée par erreur. Un scan déjà déposé reste conservé, sans être lisible par d'autres. */
  async retirerPiece(id: string, pieceId: string, version: number, acteurId: string): Promise<CandidatureDetailDto> {
    return this.etape(id, version, 'MODIFICATION', acteurId, async (tx, actuelle) => {
      const recue = actuelle.pieces.find((p) => p.pieceId === pieceId);
      if (!recue) throw new NotFoundException("Cette pièce n'a pas été reçue");
      await tx.pieceCandidature.delete({ where: { candidatureId_pieceId: { candidatureId: id, pieceId } } });
      return {
        data: {},
        action: ActionCandidature.PIECE_RETIREE,
        motif: actuelle.campagne.pieces.find((p) => p.id === pieceId)?.libelle,
        details: { pieceId, fichierId: recue.fichierId },
      };
    });
  }

  // ── Sélection ────────────────────────────────────────────────────────────

  async recevabilite(id: string, dto: RecevabiliteDto, acteurId: string): Promise<CandidatureDetailDto> {
    const cible = dto.recevable ? StatutCandidature.RECEVABLE : StatutCandidature.IRRECEVABLE;
    return this.etape(id, dto.version, cible, acteurId, (_tx, actuelle) => {
      const absents = manques(actuelle);
      if (dto.recevable && absents.length > 0) {
        throw new UnprocessableEntityException(`Dossier incomplet : ${absents.join(', ')}`);
      }
      if (!dto.recevable && !dto.motif) {
        throw new UnprocessableEntityException('Motif obligatoire pour un dossier irrecevable');
      }
      const motif = dto.motif ?? null;
      return { data: { statut: cible, motif }, action: ActionCandidature.RECEVABILITE, motif };
    });
  }

  async noter(id: string, dto: SaisirNotesDto, acteurId: string): Promise<CandidatureDetailDto> {
    if (dto.noteEcrit === undefined && dto.noteOral === undefined) {
      throw new UnprocessableEntityException('Saisir au moins une note');
    }
    return this.etape(id, dto.version, 'NOTES', acteurId, (_tx, actuelle) => {
      const avant = { noteEcrit: nombre(actuelle.noteEcrit), noteOral: nombre(actuelle.noteOral) };
      const noteEcrit = dto.noteEcrit ?? avant.noteEcrit;
      const noteOral = dto.noteOral ?? avant.noteOral;
      const moyenne =
        noteEcrit === null || noteOral === null ? null : calculerMoyenne(noteEcrit, noteOral, this.config.poidsEcrit);
      const apres = { noteEcrit, noteOral, moyenne };
      return { data: apres, action: ActionCandidature.NOTES, details: { avant, apres } };
    });
  }

  async decider(id: string, dto: DeciderCandidatureDto, acteurId: string): Promise<CandidatureDetailDto> {
    const { decision } = dto;
    return this.etape(id, dto.version, 'DECISION', acteurId, async (tx, actuelle) => {
      if (actuelle.statut === decision) throw new ConflictException('Cette candidature est déjà en liste d’attente');
      const moyenne = nombre(actuelle.moyenne);
      const suffisante = moyenne !== null && moyenne >= this.config.moyenneMinimum;
      if (decision === StatutCandidature.NON_ADMISE) {
        if (!dto.motif && (suffisante || moyenne === null)) {
          throw new UnprocessableEntityException(
            suffisante
              ? 'Motif obligatoire : ce candidat a la moyenne exigée'
              : 'Motif obligatoire : ce candidat n’a pas ses deux notes',
          );
        }
      } else if (!suffisante) {
        throw new UnprocessableEntityException(
          moyenne === null
            ? 'Les deux notes, écrit et oral, sont nécessaires'
            : `Moyenne insuffisante : ${moyenne} sur 10, minimum ${this.config.moyenneMinimum}`,
        );
      }
      if (decision === StatutCandidature.ADMISE) await this.exigerPlace(tx, actuelle.campagneId);
      const motif = dto.motif ?? null;
      return { data: { statut: decision, motif }, action: ActionCandidature.DECISION, motif };
    });
  }

  /** Désistement : libère la place d'un admis et permet une nouvelle candidature. */
  async retirer(id: string, dto: RetirerCandidatureDto, acteurId: string): Promise<CandidatureDetailDto> {
    return this.etape(id, dto.version, 'RETRAIT', acteurId, () => ({
      data: { statut: StatutCandidature.RETIREE, motif: dto.motif, cleCandidat: null },
      action: ActionCandidature.RETRAIT,
      motif: dto.motif,
    }));
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  /** Contrôle version et statut de départ, applique l'effet, puis trace. */
  private async etape(
    id: string,
    version: number,
    etape: Etape,
    acteurId: string,
    effet: (tx: Tx, actuelle: Ligne) => Effet | Promise<Effet>,
  ): Promise<CandidatureDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuelle = await tx.candidatureMaster.findUnique({ where: { id }, select: DETAIL_SELECT });
      if (!actuelle) throw new NotFoundException(INTROUVABLE);
      if (actuelle.version !== version) throw new ConflictException(CONCURRENCE);
      if (!(DEPARTS[etape] as readonly StatutCandidature[]).includes(actuelle.statut)) {
        throw new ConflictException(`Action impossible : la candidature est « ${libelleStatut(actuelle.statut)} »`);
      }
      const { data, action, motif, details } = await effet(tx, actuelle);
      const { count } = await tx.candidatureMaster.updateMany({
        where: { id, version },
        data: { ...data, version: { increment: 1 } },
      });
      if (count === 0) throw new ConflictException(CONCURRENCE);
      const statut = data.statut ?? actuelle.statut;
      await tx.journalCandidature.create({
        data: { candidatureId: id, action, statut, motif: motif ?? null, acteurId },
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE_CANDIDATURE,
        entityId: id,
        actorId: acteurId,
        details: { etape: action, avantStatut: actuelle.statut, apresStatut: statut, ...details },
      });
    });
    return this.detail(id);
  }

  /** Compte les admis sous le verrou de la campagne, gardé jusqu'à la fin de la transaction. */
  private async exigerPlace(tx: Tx, campagneId: string): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "CampagneAdmission" WHERE "id" = ${campagneId} FOR UPDATE`;
    const [{ places }, admises] = [
      await tx.campagneAdmission.findUniqueOrThrow({ where: { id: campagneId }, select: { places: true } }),
      await tx.candidatureMaster.count({ where: { campagneId, statut: StatutCandidature.ADMISE } }),
    ];
    if (admises >= places) {
      throw new ConflictException(`Les ${places} place(s) sont prises : mettre ce candidat en liste d'attente`);
    }
  }

  private identite(dto: ModifierCandidatureDto | CreerCandidatureDto) {
    return {
      nom: dto.nom,
      prenom: dto.prenom,
      dateNaissance: versDate(dto.dateNaissance),
      telephone: dto.telephone,
      email: dto.email ?? null,
      diplome: dto.diplome,
      etablissement: dto.etablissement ?? null,
      referencePaiement: dto.referencePaiement ?? null,
      cleCandidat: cleCandidat(dto.nom, dto.prenom, dto.dateNaissance),
    };
  }

  /** Deux saisies simultanées : l'index unique refuse la seconde (409 du filtre global). */
  private async exigerUnique(tx: Tx, campagneId: string, cle: string, saufId?: string): Promise<void> {
    const autre = await tx.candidatureMaster.findUnique({
      where: { campagneId_cleCandidat: { campagneId, cleCandidat: cle } },
      select: { id: true },
    });
    if (autre && autre.id !== saufId) {
      throw new ConflictException('Cette personne a déjà une candidature dans cette campagne');
    }
  }

  private async verifierScan(tx: Tx, candidatureId: string, fichierId: string, acteurId: string): Promise<void> {
    const fichier = await tx.fichierStocke.findUnique({
      where: { id: fichierId },
      select: { deposeParId: true, entity: true, entityId: true, pieceCandidature: { select: { id: true } } },
    });
    if (!fichier || fichier.deposeParId !== acteurId) {
      throw new NotFoundException('Fichier introuvable parmi vos dépôts');
    }
    if (fichier.entity !== ENTITE_CANDIDATURE || fichier.entityId !== candidatureId) {
      throw new UnprocessableEntityException(
        `Le fichier doit être déposé pour cette candidature (entity=${ENTITE_CANDIDATURE}, entityId=son identifiant)`,
      );
    }
    if (fichier.pieceCandidature) throw new ConflictException('Fichier déjà joint à une pièce');
  }
}

const CONCURRENCE = 'La candidature a été modifiée entre-temps : relire avant d’agir';

/** Ce qu'une étape change, et ce qu'en retiennent le journal et l'audit. */
interface Effet {
  data: Prisma.CandidatureMasterUpdateManyMutationInput & { statut?: StatutCandidature };
  action: ActionCandidature;
  motif?: string | null;
  details?: Record<string, Prisma.InputJsonValue | null>;
}
