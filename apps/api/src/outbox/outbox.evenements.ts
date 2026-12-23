import type {
  PayloadCategorieMoodle,
  PayloadCoursMoodle,
  PayloadDesinscriptionMoodle,
  PayloadInscriptionMoodle,
  PayloadUtilisateurMoodle,
} from '../lms-moodle/moodle-sync.events';
import type { RegistrationOutboxPayload } from '../scolarite/registration/registration.types';

/**
 * Registre typé des événements d'outbox (chantier B-05a).
 *
 * Source unique de vérité pour :
 * - la forme du `payload` de chaque type d'événement (`PayloadsEvenementsOutbox`),
 *   qui type `OutboxService.publier` ;
 * - la file BullMQ dans laquelle le relais publie chaque type
 *   (`REGISTRE_EVENEMENTS_OUTBOX`).
 *
 * Ajouter un type d'événement = ajouter une entrée dans l'interface ET dans le
 * registre (le compilateur refuse l'un sans l'autre). Un type écrit en base
 * mais absent du registre est passé en `FAILED` par le relais, avec un
 * message explicite.
 */

// ── Files BullMQ ─────────────────────────────────────────────────────────────

/**
 * Noms des files BullMQ alimentées par le relais. Ils doivent rester
 * identiques à ceux des consommateurs de `apps/worker`.
 */
export const FILES_OUTBOX = {
  /** E-mails transactionnels (consommateur : worker, chantier B-05b). */
  NOTIFICATIONS_EMAIL: 'notifications-email',
  /** Synchronisation Moodle (types ajoutés par B-10b, consommateur B-10c). */
  MOODLE_SYNC: 'moodle-sync',
  /** Génération des documents PDF numérotés (B-06a, consommateur B-06b). */
  DOCUMENTS_PDF: 'documents-pdf',
} as const;

export type NomFileOutbox = (typeof FILES_OUTBOX)[keyof typeof FILES_OUTBOX];

/**
 * Options BullMQ appliquées aux jobs de chaque file. Le nombre de tentatives
 * et le délai entre tentatives sont portés par le job lui-même : c'est donc le
 * producteur (ce relais) qui les fixe, le worker ne fait que les appliquer.
 */
export interface OptionsFileOutbox {
  /** Tentatives de traitement par le worker (1 = aucun réessai). */
  tentatives: number;
  /** Délai initial entre deux tentatives du worker, doublé à chaque échec. */
  delaiReessaiMs: number;
}

export const OPTIONS_FILES_OUTBOX: Record<NomFileOutbox, OptionsFileOutbox> = {
  // Plan backend B-05 : « 3 tentatives avec backoff ».
  [FILES_OUTBOX.NOTIFICATIONS_EMAIL]: { tentatives: 3, delaiReessaiMs: 30_000 },
  // Écriture non critique, idempotente côté moodle-service (B-10a, B-10c).
  [FILES_OUTBOX.MOODLE_SYNC]: { tentatives: 5, delaiReessaiMs: 60_000 },
  // Idempotent : l'API n'archive qu'un PDF par document (statut DEMANDE →
  // GENERE sous verrou), un rejeu après une réponse perdue est sans effet. Le
  // numéro est attribué à la demande, jamais par le worker.
  [FILES_OUTBOX.DOCUMENTS_PDF]: { tentatives: 3, delaiReessaiMs: 30_000 },
};

// ── Payloads ─────────────────────────────────────────────────────────────────

/**
 * Demande d'envoi d'un e-mail (file `notifications-email`).
 *
 * Le contenu est déjà rédigé par le module métier : le worker n'a ni accès à
 * la base ni logique métier, il se contente d'envoyer. Ne jamais y mettre de
 * secret (mot de passe, jeton) : le payload est stocké en clair dans
 * `OutboxEvent` et dans Redis.
 */
export interface EmailNotificationPayload {
  /**
   * Adresses des destinataires, de 1 à 50 (contrat de la file
   * `notifications-email`, partagé avec le worker).
   */
  destinataires: string[];
  sujet: string;
  /** Corps en texte brut, toujours présent (repli des clients sans HTML). */
  texte: string;
  /** Corps HTML facultatif. */
  html?: string;
}

/**
 * Demande de génération d'un document numéroté (file `documents-pdf`, B-06).
 *
 * Contrat minimal : l'identifiant du document seulement. Le worker lit le
 * contenu à mettre en page par la route interne de l'API
 * (`GET /interne/documents/:id/contenu`) : aucune donnée personnelle ne passe
 * par `OutboxEvent` ni par Redis.
 */
export interface DocumentGenerationPayload {
  documentId: string;
}

/**
 * Forme du payload de chaque type d'événement. La clé est la valeur stockée
 * dans `OutboxEvent.eventType`.
 */
export interface PayloadsEvenementsOutbox {
  // Notifications
  EmailNotificationRequested: EmailNotificationPayload;

  // Scolarité — workflow d'inscription. Écrits directement par
  // `RegistrationWorkflowService` (state-machine.ts, TRANSITION_EVENT_TYPE).
  DossierInscriptionSubmitted: RegistrationOutboxPayload;
  DossierInscriptionProcessing: RegistrationOutboxPayload;
  DossierInscriptionRegistered: RegistrationOutboxPayload;
  DossierInscriptionRejected: RegistrationOutboxPayload;

  // Moodle (B-10b) : écrits par `ecrireEvenementsMoodle` (lms-moodle), dans
  // l'ordre des dépendances (colonne `ordre` croissante), consommés par le worker
  // (B-10c) qui appelle services/moodle-service.
  MOODLE_UTILISATEUR_SYNC: PayloadUtilisateurMoodle;
  MOODLE_CATEGORIE_SYNC: PayloadCategorieMoodle;
  MOODLE_COURS_SYNC: PayloadCoursMoodle;
  MOODLE_INSCRIPTION_SYNC: PayloadInscriptionMoodle;
  MOODLE_DESINSCRIPTION_SYNC: PayloadDesinscriptionMoodle;

  // Documents (B-06a → B-06b) : écrit par `DocumentsService.demander`.
  DocumentGenerationDemandee: DocumentGenerationPayload;
}

export type TypeEvenementOutbox = keyof PayloadsEvenementsOutbox;

// ── Registre ─────────────────────────────────────────────────────────────────

export interface DefinitionEvenementOutbox {
  /**
   * File de destination. `null` : événement de journal métier sans
   * consommateur pour l'instant ; le relais le marque `PROCESSED` sans rien
   * publier. Lui attribuer une file plus tard ne republie pas les événements
   * déjà traités.
   */
  file: NomFileOutbox | null;
}

export const REGISTRE_EVENEMENTS_OUTBOX: Record<TypeEvenementOutbox, DefinitionEvenementOutbox> = {
  EmailNotificationRequested: { file: FILES_OUTBOX.NOTIFICATIONS_EMAIL },

  // Aucun consommateur à ce jour : l'historique du dossier fait foi
  // (RegistrationHistory). Un futur e-mail de confirmation d'inscription
  // passera par un événement `EmailNotificationRequested` distinct.
  DossierInscriptionSubmitted: { file: null },
  DossierInscriptionProcessing: { file: null },
  DossierInscriptionRegistered: { file: null },
  DossierInscriptionRejected: { file: null },

  // Synchronisation Moodle (B-10b → B-10c).
  MOODLE_UTILISATEUR_SYNC: { file: FILES_OUTBOX.MOODLE_SYNC },
  MOODLE_CATEGORIE_SYNC: { file: FILES_OUTBOX.MOODLE_SYNC },
  MOODLE_COURS_SYNC: { file: FILES_OUTBOX.MOODLE_SYNC },
  MOODLE_INSCRIPTION_SYNC: { file: FILES_OUTBOX.MOODLE_SYNC },
  MOODLE_DESINSCRIPTION_SYNC: { file: FILES_OUTBOX.MOODLE_SYNC },

  // Documents numérotés (B-06a → B-06b).
  DocumentGenerationDemandee: { file: FILES_OUTBOX.DOCUMENTS_PDF },
};

/**
 * Types d'événements **non réessayables** : finance et validation de notes
 * (`.claude/CLAUDE.md`, contraintes réseau ; plan backend § 0, définition de
 * « terminé »). Une opération qui doit s'exécuter strictement une fois ne
 * doit jamais être rejouée automatiquement :
 * - au premier échec de publication, le relais passe l'événement en `FAILED`
 *   au lieu de le remettre en `PENDING` ;
 * - un tel événement resté bloqué en `PROCESSING` passe en `FAILED`, jamais
 *   en `PENDING` (la publication a pu avoir lieu) ;
 * - le job BullMQ est publié avec une seule tentative (aucun réessai worker).
 * Seule la relance manuelle d'un `ADMIN` (`POST /outbox/:id/relancer`) le
 * remet en circulation.
 *
 * Vide à ce jour : aucun événement de finance ni de notes n'existe encore.
 * Tout futur type de ces deux domaines DOIT être ajouté ici.
 */
export const TYPES_EVENEMENTS_NON_REESSAYABLES: readonly TypeEvenementOutbox[] = [];

/**
 * Registre effectivement utilisé par le relais : injectable sous un jeton
 * Nest pour que les tests puissent fournir des types fictifs (Moodle, non
 * réessayable) sans modifier le registre réel.
 */
export interface RegistreOutbox {
  evenements: Readonly<Record<string, DefinitionEvenementOutbox>>;
  nonReessayables: ReadonlySet<string>;
  optionsFiles: Readonly<Record<NomFileOutbox, OptionsFileOutbox>>;
}

export const REGISTRE_OUTBOX = Symbol('REGISTRE_OUTBOX');

export const registreOutboxParDefaut: RegistreOutbox = {
  evenements: REGISTRE_EVENEMENTS_OUTBOX,
  nonReessayables: new Set<string>(TYPES_EVENEMENTS_NON_REESSAYABLES),
  optionsFiles: OPTIONS_FILES_OUTBOX,
};

// ── Contrat des jobs publiés ─────────────────────────────────────────────────

/**
 * Données d'un job BullMQ publié par le relais (contrat avec `apps/worker`).
 *
 * - nom du job : `eventType` ;
 * - identifiant du job (`jobId`) : `eventId`, soit l'`id` de l'`OutboxEvent`.
 *   BullMQ ignore un second ajout portant le même `jobId` tant que le premier
 *   job est conservé ; au-delà, le worker reste responsable de l'idempotence
 *   (table `ProcessedJob`, `id` = `eventId`).
 */
export interface EnveloppeJobOutbox<P = unknown> {
  eventId: string;
  eventType: string;
  aggregateId: string;
  /** Date d'écriture de l'événement (ISO 8601). */
  createdAt: string;
  payload: P;
}
