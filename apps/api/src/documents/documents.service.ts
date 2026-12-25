import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { Prisma, StatutDocumentGenere } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { OutboxService } from '../outbox/outbox.service';
import { StorageService } from '../storage/storage.service';
import { ROLE_ADMIN_DOCUMENTS } from './documents.roles';
import type {
  DemandeDemonstrationDto,
  DocumentDetailResponseDto,
  DocumentResponseDto,
  ListDocumentsQueryDto,
  PaginatedDocumentResponseDto,
  VerificationDocumentResponseDto,
} from './dto/document.dto';
import { type NumeroAttribue, NumerotationService } from './numerotation.service';

/**
 * Identifiant d'un modèle de document : nom en majuscules suivi de sa
 * version (`RELEVE_NOTES_V1`). Un document garde à vie la version avec
 * laquelle il a été demandé ; une nouvelle mise en page est une nouvelle
 * version, jamais une modification de l'ancienne.
 */
export const FORME_MODELE = /^[A-Z][A-Z0-9_]{0,50}_V[0-9]{1,3}$/;

/** Modèle générique de démonstration, connu du worker (B-06b). */
export const MODELE_DEMONSTRATION = 'DEMONSTRATION_V1';

/** Taille maximale des données d'un document, sérialisées en JSON. */
export const TAILLE_MAX_DONNEES_OCTETS = 256 * 1024;

/** Jeton de vérification : 24 octets aléatoires en base64url (32 caractères). */
const FORME_JETON = /^[A-Za-z0-9_-]{32}$/;

/** Demande de génération faite par un module métier (dans SA transaction). */
export interface DemandeDocument {
  /** Code du registre de numérotation (ex. `RELEVE_NOTES`). */
  registre: string;
  /** Modèle versionné (ex. `RELEVE_NOTES_V1`), voir `FORME_MODELE`. */
  modele: string;
  /** Objet métier documenté (ex. `Inscription` + son id), facultatif. */
  entity?: string;
  entityId?: string;
  /** Données du modèle, figées à la demande : le worker ne lit rien d'autre. */
  donnees: Record<string, unknown>;
  demandeurId: string;
  /** Date de la demande (année de numérotation) ; maintenant par défaut. */
  date?: Date;
  /**
   * Numéro déjà attribué à l'objet métier, dans le registre `registre` et
   * dans la même transaction (ex. liquidation F-04) : le document le porte,
   * aucun second numéro n'est consommé. Un numéro ne sert qu'à un document
   * (contraintes uniques de `DocumentGenere`).
   */
  numeroAttribue?: NumeroAttribue;
}

export interface DocumentDemande {
  id: string;
  numero: string;
  jetonVerification: string;
}

/** Révocation décidée par un module métier (dans SA transaction) ou par `ADMIN`. */
export interface RevocationDocument {
  documentId: string;
  /** Lisible par les lecteurs du document, jamais par la vérification publique. */
  motif: string;
  acteurId: string;
}

/** Ce qu'une règle de lecture sait d'un document. */
export interface DocumentPourLecture {
  id: string;
  modele: string;
  entity: string | null;
  entityId: string | null;
  demandeurId: string;
}

/**
 * Règle de lecture d'un module métier pour « ses » documents (ex. N-08 :
 * l'étudiant lit son relevé). Ouvre à la fois les métadonnées
 * (`GET /documents/:id`) et le PDF archivé (`GET /fichiers/:id/contenu`).
 */
export type RegleLectureDocument = (
  utilisateur: AuthenticatedUser,
  document: DocumentPourLecture,
) => boolean | Promise<boolean>;

const DOCUMENT_SELECT = {
  id: true,
  numero: true,
  registre: { select: { code: true } },
  modele: true,
  entity: true,
  entityId: true,
  statut: true,
  sha256: true,
  fichierId: true,
  demandeurId: true,
  motifEchec: true,
  demandeLe: true,
  genereLe: true,
  revoqueLe: true,
  motifRevocation: true,
} satisfies Prisma.DocumentGenereSelect;

type DocumentSelectionne = Prisma.DocumentGenereGetPayload<{ select: typeof DOCUMENT_SELECT }>;

function versReponse({ registre, ...reste }: DocumentSelectionne): DocumentResponseDto {
  return { ...reste, registre: registre.code };
}

const MESSAGE_INTROUVABLE = 'Document introuvable';

/**
 * Documents numérotés générés en PDF (chantier B-06a).
 *
 * Cycle de vie : `DEMANDE` (numéro attribué, événement d'outbox écrit) →
 * `GENERE` (PDF reçu du worker, archivé, empreinte enregistrée) ou `ECHEC`
 * (échec définitif signalé par le worker, motif obligatoire). Un document en
 * échec se relance (`ECHEC` → `DEMANDE`) avec le MÊME numéro : un numéro
 * attribué n'est jamais perdu ni réattribué.
 *
 * Révocation (B-06c) : indépendante du statut et définitive. Un document
 * révoqué garde son numéro et son archive, mais n'est plus valide à la
 * vérification publique et ne se relance plus. Le module métier révoque les
 * siens (`revoquer`) ; `ADMIN` peut révoquer tout document.
 *
 * Lecture : demandeur, `ADMIN` (administration des documents) et règles des
 * modules métier par modèle. Le PDF lui-même suit les règles du stockage :
 * déposant (le demandeur) et règles par modèle, sans passe-droit `ADMIN`.
 */
@Injectable()
export class DocumentsService implements OnModuleInit {
  private readonly logger = new Logger(DocumentsService.name);
  private readonly reglesLecture = new Map<string, RegleLectureDocument>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly numerotation: NumerotationService,
    private readonly storage: StorageService,
  ) {}

  onModuleInit(): void {
    // Le PDF d'un document est archivé au nom de son demandeur (qui le lit
    // donc déjà) ; les règles par modèle l'ouvrent aux autres lecteurs.
    this.storage.enregistrerRegleAcces('DocumentGenere', async (utilisateur, fichier) => {
      if (!fichier.entityId) return false;
      const document = await this.prisma.documentGenere.findUnique({
        where: { id: fichier.entityId },
        select: { id: true, modele: true, entity: true, entityId: true, demandeurId: true, fichierId: true },
      });
      // Le rattachement se vérifie ici : entity/entityId ne prouvent rien seuls.
      if (!document || document.fichierId !== fichier.id) return false;
      return this.regleModeleAccorde(utilisateur, document);
    });
  }

  /**
   * Ouvre la lecture des documents d'un modèle selon la règle d'un module
   * métier. Une seule règle par modèle : un second enregistrement est une
   * erreur de programmation.
   */
  enregistrerRegleLecture(modele: string, regle: RegleLectureDocument): void {
    if (!FORME_MODELE.test(modele)) {
      throw new Error(`Modèle de document mal formé : ${modele}`);
    }
    if (this.reglesLecture.has(modele)) {
      throw new Error(`Règle de lecture déjà enregistrée pour le modèle ${modele}`);
    }
    this.reglesLecture.set(modele, regle);
  }

  // ── Demande (appelée par les modules métier, dans leur transaction) ──────

  /**
   * Attribue le numéro (ou reprend `numeroAttribue`), crée le document à l'état `DEMANDE`, écrit
   * l'événement `DocumentGenerationDemandee` et l'audit `CREATE`, le tout dans
   * la transaction `tx` de l'appelant : si sa mutation est annulée, le numéro,
   * le document et l'événement le sont aussi (aucun trou, aucun PDF pour une
   * opération annulée).
   *
   * Les `donnees` ne sont ni journalisées ni envoyées dans l'événement : le
   * worker les relit par la route interne.
   */
  async demander(tx: Prisma.TransactionClient, demande: DemandeDocument): Promise<DocumentDemande> {
    if (!FORME_MODELE.test(demande.modele)) {
      throw new BadRequestException(`Modèle de document mal formé : ${demande.modele}`);
    }
    if ((demande.entity === undefined) !== (demande.entityId === undefined)) {
      throw new BadRequestException('entity et entityId se renseignent ensemble');
    }
    const { donnees } = demande;
    if (donnees === null || typeof donnees !== 'object' || Array.isArray(donnees)) {
      throw new BadRequestException('Les données du document doivent être un objet');
    }
    if (Buffer.byteLength(JSON.stringify(donnees), 'utf8') > TAILLE_MAX_DONNEES_OCTETS) {
      throw new BadRequestException(
        `Données du document trop volumineuses (maximum ${TAILLE_MAX_DONNEES_OCTETS} octets)`,
      );
    }

    const date = demande.date ?? new Date();
    const numero = demande.numeroAttribue ?? (await this.numerotation.attribuer(tx, demande.registre, date));

    const document = await tx.documentGenere.create({
      data: {
        registreId: numero.registreId,
        annee: numero.annee,
        sequence: numero.sequence,
        numero: numero.numero,
        modele: demande.modele,
        entity: demande.entity ?? null,
        entityId: demande.entityId ?? null,
        donnees: donnees as Prisma.InputJsonValue,
        jetonVerification: randomBytes(24).toString('base64url'),
        demandeurId: demande.demandeurId,
        demandeLe: date,
      },
      select: { id: true, numero: true, jetonVerification: true },
    });

    await this.outbox.publier(tx, {
      eventType: 'DocumentGenerationDemandee',
      aggregateId: document.id,
      payload: { documentId: document.id },
    });

    await this.audit.record(tx, {
      action: 'CREATE',
      entity: 'DocumentGenere',
      entityId: document.id,
      actorId: demande.demandeurId,
      details: {
        numero: document.numero,
        registre: demande.registre,
        modele: demande.modele,
        objetEntity: demande.entity ?? null,
        objetEntityId: demande.entityId ?? null,
      },
    });

    return document;
  }

  /** Document de démonstration (ADMIN) : exerce la chaîne de bout en bout. */
  async demanderDemonstration(
    dto: DemandeDemonstrationDto,
    actorId: string,
  ): Promise<DocumentDetailResponseDto> {
    const { id } = await this.prisma.$transaction(
      (tx) =>
        this.demander(tx, {
          registre: dto.registre,
          modele: MODELE_DEMONSTRATION,
          donnees: { titre: dto.titre.trim(), texte: dto.texte.trim() },
          demandeurId: actorId,
        }),
      { timeout: 10_000, maxWait: 5_000 },
    );
    return this.chargerDetail(id);
  }

  // ── Consultation ─────────────────────────────────────────────────────────

  async findAll(query: ListDocumentsQueryDto): Promise<PaginatedDocumentResponseDto> {
    const where: Prisma.DocumentGenereWhereInput = {
      statut: query.statut,
      registre: query.registre ? { code: query.registre } : undefined,
      modele: query.modele,
      entity: query.entity,
      entityId: query.entityId,
      numero: query.numero,
    };
    const [rows, total] = await Promise.all([
      this.prisma.documentGenere.findMany({
        where,
        select: DOCUMENT_SELECT,
        orderBy: [{ demandeLe: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.documentGenere.count({ where }),
    ]);
    return { data: rows.map(versReponse), meta: metaPagination(total, query.page, query.limit) };
  }

  /** Lecture réservée au demandeur, à `ADMIN` et aux règles par modèle ; sinon 404. */
  async findOne(id: string, utilisateur: AuthenticatedUser): Promise<DocumentDetailResponseDto> {
    const document = await this.prisma.documentGenere.findUnique({
      where: { id },
      select: { ...DOCUMENT_SELECT, jetonVerification: true },
    });
    if (!document) throw new NotFoundException(MESSAGE_INTROUVABLE);

    const autorise =
      document.demandeurId === utilisateur.id ||
      utilisateur.roles.includes(ROLE_ADMIN_DOCUMENTS) ||
      (await this.regleModeleAccorde(utilisateur, document));
    if (!autorise) throw new NotFoundException(MESSAGE_INTROUVABLE);

    const { jetonVerification, ...reste } = document;
    return { ...versReponse(reste), jetonVerification };
  }

  /**
   * Vérification publique par le jeton imprimé (QR code) : numéro, type,
   * date, empreinte, validité et date de révocation ; jamais le contenu, le
   * titulaire ni le motif de révocation. L'empreinte reste donnée pour un
   * document révoqué : elle distingue un original révoqué d'un faux. Un jeton
   * inconnu ou mal formé répond 404 sans détail.
   */
  async verifier(jeton: string): Promise<VerificationDocumentResponseDto> {
    if (!FORME_JETON.test(jeton)) throw new NotFoundException(MESSAGE_INTROUVABLE);
    const document = await this.prisma.documentGenere.findUnique({
      where: { jetonVerification: jeton },
      select: {
        numero: true,
        statut: true,
        sha256: true,
        demandeLe: true,
        genereLe: true,
        revoqueLe: true,
        registre: { select: { libelle: true } },
      },
    });
    if (!document) throw new NotFoundException(MESSAGE_INTROUVABLE);
    const genere = document.statut === StatutDocumentGenere.GENERE;
    return {
      numero: document.numero,
      type: document.registre.libelle,
      date: document.genereLe ?? document.demandeLe,
      sha256: genere ? document.sha256 : null,
      valide: genere && document.revoqueLe === null,
      revoqueLe: document.revoqueLe,
    };
  }

  // ── Relance (ADMIN) ──────────────────────────────────────────────────────

  /**
   * Remet un document `ECHEC` en `DEMANDE`, avec le même numéro, et écrit un
   * nouvel événement de génération. Mise à jour conditionnelle et audit
   * `UPDATE` dans la même transaction : deux relances simultanées ne
   * produisent qu'un effet.
   */
  async relancer(id: string, actorId: string): Promise<DocumentDetailResponseDto> {
    await this.prisma.$transaction(
      async (tx) => {
        const avant = await tx.documentGenere.findUnique({
          where: { id },
          select: { statut: true, numero: true, motifEchec: true, revoqueLe: true },
        });
        if (!avant) throw new NotFoundException(MESSAGE_INTROUVABLE);
        if (avant.revoqueLe) {
          throw new ConflictException(`Le document ${avant.numero} est révoqué : il ne se relance plus`);
        }
        if (avant.statut !== StatutDocumentGenere.ECHEC) {
          throw new ConflictException(
            `Seul un document en ECHEC peut être relancé (statut actuel : ${avant.statut})`,
          );
        }
        const { count } = await tx.documentGenere.updateMany({
          where: { id, statut: StatutDocumentGenere.ECHEC, revoqueLe: null },
          data: { statut: StatutDocumentGenere.DEMANDE, motifEchec: null },
        });
        if (count === 0) {
          throw new ConflictException(`Le document ${id} a changé de statut entre-temps`);
        }
        await this.outbox.publier(tx, {
          eventType: 'DocumentGenerationDemandee',
          aggregateId: id,
          payload: { documentId: id },
        });
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'DocumentGenere',
          entityId: id,
          actorId,
          details: {
            numero: avant.numero,
            de: StatutDocumentGenere.ECHEC,
            vers: StatutDocumentGenere.DEMANDE,
            motifEchecPrecedent: avant.motifEchec,
          },
        });
      },
      { timeout: 10_000, maxWait: 5_000 },
    );
    this.logger.log(`Document ${id} relancé par ${actorId}`);
    return this.chargerDetail(id);
  }

  // ── Révocation (B-06c) ───────────────────────────────────────────────────

  /**
   * Révoque un document dans la transaction du module métier, quel que soit
   * son statut de génération : un PDF déposé ensuite par le worker est archivé
   * mais n'est jamais valide. Mise à jour conditionnelle et audit `UPDATE`
   * (sans le motif, conservé sur le document). Renvoie `false`, sans rien
   * écrire, si le document était déjà révoqué : la première révocation fait foi.
   */
  async revoquer(tx: Prisma.TransactionClient, revocation: RevocationDocument): Promise<boolean> {
    const { documentId, acteurId } = revocation;
    const motif = revocation.motif.trim();
    if (!motif) throw new BadRequestException('Motif de révocation vide');

    const document = await tx.documentGenere.findUnique({
      where: { id: documentId },
      select: { numero: true, statut: true },
    });
    if (!document) throw new NotFoundException(MESSAGE_INTROUVABLE);
    const { count } = await tx.documentGenere.updateMany({
      where: { id: documentId, revoqueLe: null },
      data: { revoqueLe: new Date(), revoqueParId: acteurId, motifRevocation: motif },
    });
    if (count === 0) return false;
    await this.audit.record(tx, {
      action: 'UPDATE',
      entity: 'DocumentGenere',
      entityId: documentId,
      actorId: acteurId,
      details: { operation: 'revocation', numero: document.numero, statut: document.statut },
    });
    return true;
  }

  /** Révocation par `ADMIN` ; 409 si le document est déjà révoqué. */
  async revoquerParAdmin(id: string, motif: string, actorId: string): Promise<DocumentDetailResponseDto> {
    await this.prisma.$transaction(
      async (tx) => {
        const faite = await this.revoquer(tx, { documentId: id, motif, acteurId: actorId });
        if (!faite) throw new ConflictException('Ce document est déjà révoqué');
      },
      { timeout: 10_000, maxWait: 5_000 },
    );
    this.logger.log(`Document ${id} révoqué par ${actorId}`);
    return this.chargerDetail(id);
  }

  // ── Interne ──────────────────────────────────────────────────────────────

  private async chargerDetail(id: string): Promise<DocumentDetailResponseDto> {
    const { jetonVerification, ...reste } = await this.prisma.documentGenere.findUniqueOrThrow({
      where: { id },
      select: { ...DOCUMENT_SELECT, jetonVerification: true },
    });
    return { ...versReponse(reste), jetonVerification };
  }

  private async regleModeleAccorde(
    utilisateur: AuthenticatedUser,
    document: DocumentPourLecture,
  ): Promise<boolean> {
    const regle = this.reglesLecture.get(document.modele);
    if (!regle) return false;
    return regle(utilisateur, {
      id: document.id,
      modele: document.modele,
      entity: document.entity,
      entityId: document.entityId,
      demandeurId: document.demandeurId,
    });
  }
}
