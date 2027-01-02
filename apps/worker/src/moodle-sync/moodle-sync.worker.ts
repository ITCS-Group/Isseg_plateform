import { Job, UnrecoverableError, Worker } from 'bullmq';
import { optionsRedisConsommateur } from '../config/redis-connection';
import type {
  ConfigMoodleSync,
  ConfigMoodleSyncActive,
} from '../config/moodle-sync.config';
import {
  ResultatAppel,
  appelerMoodleService,
  detailsResultat,
  messageEchec,
} from './moodle-service.client';
import {
  MOODLE_SYNC_QUEUE_NAME,
  ROUTES_MOODLE_SYNC,
  TENTATIVES_MOODLE_SYNC,
} from './moodle-sync.constants';
import {
  DonneesJobMoodleInvalidesError,
  MOTIF_IDENTIFIANT,
  validerDonneesJobMoodleSync,
} from './moodle-sync.validation';

/**
 * Journal du consommateur. Règle : jamais le payload, ni l'e-mail, ni le
 * nom, ni le secret — seulement l'id de l'événement, son type, la route, le
 * statut HTTP, l'`operation`, la tentative et la durée.
 */
export interface JournalMoodleSync {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

const PREFIXE = '[moodle-sync]';

const journalConsole: JournalMoodleSync = {
  info: (message) => console.log(`${PREFIXE} ${message}`),
  warn: (message) => console.warn(`${PREFIXE} ${message}`),
  error: (message) => console.error(`${PREFIXE} ${message}`),
};

/** Identifiant journalisable : on ne recopie pas une valeur de forme inattendue. */
function identifiantSur(valeur: unknown): string {
  return typeof valeur === 'string' && MOTIF_IDENTIFIANT.test(valeur)
    ? valeur
    : 'illisible';
}

export interface DependancesProcesseurMoodleSync {
  config: Pick<
    ConfigMoodleSyncActive,
    'urlService' | 'secret' | 'delaiExpirationMs'
  >;
  journal?: JournalMoodleSync;
  /** Remplaçable en test : aucun appel réseau réel dans les tests. */
  fetch?: typeof fetch;
  /** Horloge en ms, pour mesurer la durée de l'appel (remplaçable en test). */
  maintenant?: () => number;
}

export interface ResultatJobMoodleSync {
  operation: string;
  statut: number;
}

/**
 * Traitement d'un job `moodle-sync` :
 * - données invalides ou type inconnu → `UnrecoverableError` ;
 * - appel de la route correspondant au type, payload transmis tel quel ;
 * - réponse classée par `classerReponse` : erreur réessayable → erreur
 *   ordinaire (BullMQ réessaie selon les options posées par le relais :
 *   5 tentatives, backoff exponentiel à partir de 60 s) ; erreur définitive
 *   → `UnrecoverableError`.
 *
 * Les messages des erreurs levées sont construits ici (`messageEchec`) :
 * BullMQ les conserve dans Redis et ils ne doivent contenir ni donnée
 * personnelle ni secret.
 */
export function creerProcesseurMoodleSync(
  deps: DependancesProcesseurMoodleSync,
): (job: Job) => Promise<ResultatJobMoodleSync> {
  const journal = deps.journal ?? journalConsole;
  const maintenant = deps.maintenant ?? (() => Date.now());

  return async (job: Job): Promise<ResultatJobMoodleSync> => {
    const tentative = job.attemptsMade + 1;
    const tentativesPrevues = job.opts.attempts ?? 1;

    let donnees;
    try {
      donnees = validerDonneesJobMoodleSync(job.data);
    } catch (erreur) {
      const problemes =
        erreur instanceof DonneesJobMoodleInvalidesError
          ? erreur.problemes
          : [];
      journal.error(
        `jobId=${identifiantSur(job.id)} resultat=donnees_invalides problemes=${problemes.length}`,
      );
      throw new UnrecoverableError(
        erreur instanceof DonneesJobMoodleInvalidesError
          ? erreur.message
          : 'Données du job moodle-sync invalides',
      );
    }

    const { eventId, eventType, payload } = donnees;
    const route = ROUTES_MOODLE_SYNC[eventType];
    const contexte = `eventId=${eventId} type=${eventType} route=${route}`;

    if (job.id !== eventId) {
      journal.warn(`${contexte} avertissement=jobId_different_de_eventId`);
    }
    if (job.name !== eventType) {
      journal.warn(`${contexte} avertissement=nom_job_different_de_eventType`);
    }
    if (job.opts.attempts !== TENTATIVES_MOODLE_SYNC) {
      journal.warn(
        `${contexte} avertissement=options_reessai_hors_contrat attempts=${tentativesPrevues}`,
      );
    }

    const debut = maintenant();
    const resultat: ResultatAppel = await appelerMoodleService(route, payload, {
      ...deps.config,
      ...(deps.fetch ? { fetch: deps.fetch } : {}),
    });
    const suivi = `${detailsResultat(resultat)} tentative=${tentative}/${tentativesPrevues} duree_ms=${Math.max(0, Math.round(maintenant() - debut))}`;

    if (resultat.issue === 'succes') {
      journal.info(`${contexte} resultat=succes ${suivi}`);
      return { operation: resultat.operation, statut: resultat.statut };
    }

    const message = messageEchec(
      resultat,
      route,
      deps.config.delaiExpirationMs,
    );
    if (resultat.issue === 'definitive') {
      journal.error(`${contexte} resultat=echec_definitif ${suivi}`);
      throw new UnrecoverableError(message);
    }
    if (tentative >= tentativesPrevues) {
      // Dernière tentative : BullMQ passe le job en échec ; il faudra le
      // rejouer manuellement une fois la cause levée.
      journal.error(`${contexte} resultat=echec_reessayable_abandon ${suivi}`);
    } else {
      journal.warn(`${contexte} resultat=echec_reessayable ${suivi}`);
    }
    throw new Error(message);
  };
}

export interface ConsommateurMoodleSync {
  worker: Worker;
  fermer(): Promise<void>;
}

/**
 * Démarre le consommateur de la file `moodle-sync`, ou renvoie `undefined`
 * quand la synchronisation est désactivée (MOODLE_SYNC_ACTIF=false) : aucune
 * connexion à Redis ni au microservice n'est alors ouverte.
 *
 * Concurrence : `MOODLE_SYNC_CONCURRENCE` (défaut 1), pour traiter les
 * événements dans l'ordre où le relais les publie (compte, catégorie, cours,
 * inscriptions) et limiter les 422 `DEPENDANCE_ABSENTE`.
 */
export function createMoodleSyncWorker(
  config: ConfigMoodleSync,
  journal: JournalMoodleSync = journalConsole,
): ConsommateurMoodleSync | undefined {
  if (!config.actif) {
    journal.info(
      'synchronisation Moodle désactivée (MOODLE_SYNC_ACTIF=false) : consommateur non démarré',
    );
    return undefined;
  }

  const worker = new Worker(
    MOODLE_SYNC_QUEUE_NAME,
    creerProcesseurMoodleSync({ config, journal }),
    { ...optionsRedisConsommateur, concurrency: config.concurrence },
  );
  // Sans écouteur, une erreur de connexion à Redis émise par le worker
  // arrêterait le processus. Le message d'ioredis ne contient pas de secret.
  worker.on('error', (erreur: Error) => {
    journal.error(`erreur du consommateur : ${erreur.message}`);
  });
  journal.info(
    `consommateur démarré (concurrence=${config.concurrence} delai_ms=${config.delaiExpirationMs})`,
  );

  return {
    worker,
    fermer: () => worker.close(),
  };
}
