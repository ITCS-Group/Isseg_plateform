/**
 * Contrat de la file `documents-pdf` (chantier B-06), partagé avec l'API :
 * - producteur : `DocumentsService.demander` (apps/api/src/documents) écrit un
 *   `OutboxEvent` `DocumentGenerationDemandee`, publié par le relais (B-05a) ;
 * - nom du job : l'`eventType` ; `jobId` : l'id de l'`OutboxEvent` ;
 * - données : `{ eventId, eventType, aggregateId, createdAt, payload }`, où
 *   `payload` vaut `{ documentId }` et rien d'autre (aucune donnée
 *   personnelle dans Redis) ;
 * - options : 3 tentatives, backoff exponentiel à partir de 30 s, fixées par
 *   le relais (`OPTIONS_FILES_OUTBOX` de l'API).
 *
 * Le contenu à mettre en page et le dépôt du PDF passent par les routes
 * internes de l'API (`/api/v1/interne/documents/:id/...`), protégées par le
 * secret partagé `DOCUMENTS_SERVICE_SECRET`.
 */
export const DOCUMENTS_PDF_QUEUE_NAME = 'documents-pdf';

export const TYPE_EVENEMENT_DOCUMENT = 'DocumentGenerationDemandee';

/** Tentatives prévues par le relais (`OPTIONS_FILES_OUTBOX` de l'API). */
export const TENTATIVES_DOCUMENTS_PDF = 3;

/** En-tête portant le secret partagé avec l'API. */
export const EN_TETE_SECRET_SERVICE = 'X-Service-Token';
