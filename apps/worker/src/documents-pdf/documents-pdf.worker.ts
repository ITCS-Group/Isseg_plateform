import { createHash } from 'node:crypto';
import { Job, UnrecoverableError, Worker } from 'bullmq';
import type { ConfigDocumentsPdf, ConfigDocumentsPdfActive } from '../config/documents-pdf.config';
import { optionsRedisConsommateur } from '../config/redis-connection';
import {
  type ContenuDocument,
  type EchecAppel,
  type OptionsApiDocuments,
  type ResultatAppel,
  deposerPdf,
  detailsResultat,
  lireContenu,
  messageEchec,
  signalerEchec,
} from './api-documents.client';
import {
  DOCUMENTS_PDF_QUEUE_NAME,
  TENTATIVES_DOCUMENTS_PDF,
  TYPE_EVENEMENT_DOCUMENT,
} from './documents-pdf.constants';
import { DonneesModeleInvalidesError, type ModeleDocument, trouverModele } from './modeles';
import { rendrePdf } from './rendu-pdf';

/**
 * Journal du consommateur. Règle : jamais les données du document, ni le
 * secret, ni le jeton de vérification — seulement l'id de l'événement et du
 * document, son numéro, le modèle, l'étape, le statut HTTP, la tentative et
 * la durée.
 */
export interface JournalDocumentsPdf {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

const PREFIXE = '[documents-pdf]';

const journalConsole: JournalDocumentsPdf = {
  info: (message) => console.log(`${PREFIXE} ${message}`),
  warn: (message) => console.warn(`${PREFIXE} ${message}`),
  error: (message) => console.error(`${PREFIXE} ${message}`),
};

/** Forme d'un identifiant journalisable et transmissible dans une URL. */
const MOTIF_IDENTIFIANT = /^[A-Za-z0-9_.:-]{1,200}$/;

function identifiantSur(valeur: unknown): string {
  return typeof valeur === 'string' && MOTIF_IDENTIFIANT.test(valeur) ? valeur : 'illisible';
}

export interface DonneesJobDocument {
  eventId: string;
  documentId: string;
}

/**
 * Contrôle l'enveloppe d'un job `documents-pdf` (contrat B-05a) : type
 * attendu et `payload.documentId` identifiant. Lève une erreur dont le
 * message ne cite aucune valeur.
 */
export function validerDonneesJobDocument(donnees: unknown): DonneesJobDocument {
  const objet = (typeof donnees === 'object' && donnees !== null ? donnees : {}) as Record<string, unknown>;
  const payload = (
    typeof objet.payload === 'object' && objet.payload !== null ? objet.payload : {}
  ) as Record<string, unknown>;
  const problemes: string[] = [];
  if (typeof objet.eventId !== 'string' || !MOTIF_IDENTIFIANT.test(objet.eventId)) {
    problemes.push('eventId : identifiant attendu');
  }
  if (objet.eventType !== TYPE_EVENEMENT_DOCUMENT) {
    problemes.push(`eventType : ${TYPE_EVENEMENT_DOCUMENT} attendu`);
  }
  if (typeof payload.documentId !== 'string' || !MOTIF_IDENTIFIANT.test(payload.documentId)) {
    problemes.push('payload.documentId : identifiant attendu');
  }
  if (problemes.length > 0) {
    throw new UnrecoverableError(`Données du job documents-pdf invalides : ${problemes.join(' ; ')}`);
  }
  return { eventId: objet.eventId as string, documentId: payload.documentId as string };
}

export interface DependancesProcesseurDocumentsPdf {
  config: Pick<ConfigDocumentsPdfActive, 'urlApi' | 'secret' | 'urlVerification' | 'delaiExpirationMs'>;
  journal?: JournalDocumentsPdf;
  /** Remplaçable en test : aucun appel réseau réel dans les tests. */
  fetch?: typeof fetch;
  /** Horloge en ms, pour mesurer la durée (remplaçable en test). */
  maintenant?: () => number;
}

export type IssueJobDocument = 'GENERE' | 'DEJA_TRAITE';

export interface ResultatJobDocument {
  issue: IssueJobDocument;
  numero?: string;
  sha256?: string;
}

/**
 * Traitement d'un job `documents-pdf` :
 * 1. lecture du contenu par l'API ; un document qui n'est plus `DEMANDE`
 *    (déjà généré, en échec) termine le job sans rien faire ;
 * 2. modèle versionné et validation de ses données ; modèle inconnu ou
 *    données non conformes → échec définitif ;
 * 3. rendu PDF déterministe (numéro, QR code de vérification), empreinte
 *    SHA-256 ;
 * 4. dépôt du PDF à l'API, qui l'archive et passe le document en `GENERE`.
 *
 * Échecs : une erreur réessayable lève une erreur ordinaire (BullMQ
 * réessaie : 3 tentatives, backoff à partir de 30 s) ; un échec définitif,
 * ou réessayable à la dernière tentative, est d'abord **signalé à l'API**
 * (`DEMANDE → ECHEC` avec motif, audité, relançable par un ADMIN) puis lève
 * une erreur : un document n'échoue jamais en silence. Si le signalement
 * lui-même échoue, le document reste `DEMANDE`, visible dans
 * `GET /documents?statut=DEMANDE`, et l'erreur est journalisée.
 */
export function creerProcesseurDocumentsPdf(
  deps: DependancesProcesseurDocumentsPdf,
): (job: Job) => Promise<ResultatJobDocument> {
  const journal = deps.journal ?? journalConsole;
  const maintenant = deps.maintenant ?? (() => Date.now());
  const api: OptionsApiDocuments = {
    urlApi: deps.config.urlApi,
    secret: deps.config.secret,
    delaiExpirationMs: deps.config.delaiExpirationMs,
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
  };

  return async (job: Job): Promise<ResultatJobDocument> => {
    const tentative = job.attemptsMade + 1;
    const tentativesPrevues = job.opts.attempts ?? 1;
    const derniere = tentative >= tentativesPrevues;
    const debut = maintenant();

    let donneesJob: DonneesJobDocument;
    try {
      donneesJob = validerDonneesJobDocument(job.data);
    } catch (erreur) {
      journal.error(`jobId=${identifiantSur(job.id)} resultat=donnees_invalides`);
      throw erreur;
    }
    const { eventId, documentId } = donneesJob;
    let contexte = `eventId=${eventId} documentId=${documentId}`;
    if (job.opts.attempts !== TENTATIVES_DOCUMENTS_PDF) {
      journal.warn(`${contexte} avertissement=options_reessai_hors_contrat attempts=${tentativesPrevues}`);
    }
    const suivi = () =>
      `tentative=${tentative}/${tentativesPrevues} duree_ms=${Math.max(0, Math.round(maintenant() - debut))}`;

    /** Signale l'échec définitif à l'API, puis lève l'erreur du job. */
    const echouer = async (motif: string, etape: string): Promise<never> => {
      const signalement = await signalerEchec(documentId, motif, api);
      if (signalement.issue === 'succes' || signalement.issue === 'conflit') {
        journal.error(`${contexte} etape=${etape} resultat=echec_signale ${suivi()}`);
      } else {
        journal.error(
          `${contexte} etape=${etape} resultat=echec_non_signale ${detailsResultat(signalement)} ${suivi()}`,
        );
      }
      throw new UnrecoverableError(motif);
    };

    /** Échec d'un appel : réessai, ou échec signalé à la dernière tentative. */
    const traiterEchecAppel = async (resultat: EchecAppel, etape: string): Promise<never> => {
      const message = messageEchec(resultat, etape, deps.config.delaiExpirationMs);
      if (resultat.issue === 'definitive') {
        if (resultat.motif === 'document_introuvable') {
          // Rien à signaler : le document n'existe pas (ou plus) côté API.
          journal.error(`${contexte} etape=${etape} resultat=document_introuvable ${suivi()}`);
          throw new UnrecoverableError(message);
        }
        return echouer(message, etape);
      }
      if (derniere) return echouer(`${message} (tentatives épuisées)`, etape);
      journal.warn(`${contexte} etape=${etape} resultat=echec_reessayable ${detailsResultat(resultat)} ${suivi()}`);
      throw new Error(`${message} : nouvelle tentative automatique`);
    };

    // 1. Contenu
    const lecture: ResultatAppel<ContenuDocument> = await lireContenu(documentId, api);
    if (lecture.issue === 'conflit') {
      journal.info(`${contexte} etape=contenu resultat=deja_traite ${suivi()}`);
      return { issue: 'DEJA_TRAITE' };
    }
    if (lecture.issue !== 'succes') return traiterEchecAppel(lecture, 'contenu');
    const document = lecture.valeur;
    contexte += ` numero=${identifiantSur(document.numero)} modele=${identifiantSur(document.modele)}`;
    if (document.statut !== 'DEMANDE' || document.donnees === null) {
      journal.info(`${contexte} resultat=deja_traite statut=${document.statut} ${suivi()}`);
      return { issue: 'DEJA_TRAITE', numero: document.numero };
    }

    // 2. Modèle et données
    const modele: ModeleDocument<unknown> | undefined = trouverModele(document.modele);
    if (!modele) {
      return echouer(`Modèle inconnu du worker : ${identifiantSur(document.modele)}`, 'modele');
    }
    let donnees: unknown;
    try {
      donnees = modele.valider(document.donnees);
    } catch (erreur) {
      if (erreur instanceof DonneesModeleInvalidesError) return echouer(erreur.message, 'modele');
      throw erreur;
    }

    // 3. Rendu
    let pdf: Buffer;
    try {
      pdf = await rendrePdf(modele, donnees, {
        numero: document.numero,
        demandeLe: document.demandeLe,
        urlVerification: `${deps.config.urlVerification}/${encodeURIComponent(document.jetonVerification)}`,
      });
    } catch (erreur) {
      // Le message de PDFKit peut citer un fragment du texte : non recopié.
      const nom = erreur instanceof Error ? erreur.name : 'erreur';
      return echouer(`Rendu PDF impossible (${nom})`, 'rendu');
    }
    const sha256 = createHash('sha256').update(pdf).digest('hex');

    // 4. Dépôt (idempotent côté API)
    const depot = await deposerPdf(documentId, pdf, sha256, `${document.numero}.pdf`, api);
    if (depot.issue === 'conflit') {
      journal.warn(`${contexte} etape=depot resultat=deja_traite statut=409 ${suivi()}`);
      return { issue: 'DEJA_TRAITE', numero: document.numero };
    }
    if (depot.issue !== 'succes') return traiterEchecAppel(depot, 'depot');

    journal.info(`${contexte} resultat=genere octets=${pdf.length} ${suivi()}`);
    return { issue: 'GENERE', numero: document.numero, sha256 };
  };
}

export interface ConsommateurDocumentsPdf {
  worker: Worker;
  fermer(): Promise<void>;
}

/**
 * Démarre le consommateur de la file `documents-pdf`, ou renvoie `undefined`
 * quand la génération est désactivée (DOCUMENTS_ACTIFS=false) : aucune
 * connexion à Redis ni à l'API n'est alors ouverte.
 */
export function createDocumentsPdfWorker(
  config: ConfigDocumentsPdf,
  journal: JournalDocumentsPdf = journalConsole,
): ConsommateurDocumentsPdf | undefined {
  if (!config.actif) {
    journal.info('génération de documents désactivée (DOCUMENTS_ACTIFS=false) : consommateur non démarré');
    return undefined;
  }

  const worker = new Worker(DOCUMENTS_PDF_QUEUE_NAME, creerProcesseurDocumentsPdf({ config, journal }), {
    ...optionsRedisConsommateur,
    concurrency: config.concurrence,
  });
  // Sans écouteur, une erreur de connexion à Redis arrêterait le processus.
  worker.on('error', (erreur: Error) => {
    journal.error(`erreur du consommateur : ${erreur.message}`);
  });
  journal.info(`consommateur démarré (concurrence=${config.concurrence} delai_ms=${config.delaiExpirationMs})`);

  return { worker, fermer: () => worker.close() };
}
