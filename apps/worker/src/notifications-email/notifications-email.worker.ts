import { Job, UnrecoverableError, Worker } from 'bullmq';
import { redisConnection } from '../config/redis-connection';
import type { ConfigEmail } from '../config/email.config';
import {
  EnvoyeurEmail,
  ResultatEnvoi,
  creerEnvoyeurJournal,
  creerEnvoyeurSmtp,
} from './envoyeur-email';
import {
  MAX_TENTATIVES_EMAIL,
  NOTIFICATIONS_EMAIL_QUEUE_NAME,
} from './notifications-email.constants';
import {
  DonneesJobInvalidesError,
  validerDonneesJobEmail,
} from './notifications-email.validation';
import { classerErreurSmtp, decrireErreurSmtp } from './smtp-erreurs';

/**
 * Journal du consommateur. Règle : aucun contenu de message, aucune adresse,
 * aucun secret — seulement l'id de l'événement, le nombre de destinataires,
 * le résultat et, en cas d'échec, les codes d'erreur.
 */
export interface JournalEmail {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

const PREFIXE = '[notifications-email]';

const journalConsole: JournalEmail = {
  info: (message) => console.log(`${PREFIXE} ${message}`),
  warn: (message) => console.warn(`${PREFIXE} ${message}`),
  error: (message) => console.error(`${PREFIXE} ${message}`),
};

/** Identifiant journalisable : on ne recopie pas une valeur de forme inattendue. */
function identifiantSur(valeur: unknown): string {
  return typeof valeur === 'string' && /^[A-Za-z0-9_.:-]{1,200}$/.test(valeur)
    ? valeur
    : 'illisible';
}

export interface DependancesProcesseur {
  envoyeur: EnvoyeurEmail;
  journal?: JournalEmail;
}

export type ResultatJobEmail = ResultatEnvoi;

/**
 * Traitement d'un job `notifications-email` :
 * - données invalides → `UnrecoverableError` (aucun réessai) ;
 * - erreur SMTP définitive → `UnrecoverableError` ;
 * - erreur transitoire → erreur ordinaire, que BullMQ réessaie selon les
 *   options du job (`OPTIONS_JOB_NOTIFICATIONS_EMAIL`), sans jamais dépasser
 *   `MAX_TENTATIVES_EMAIL` même si le producteur en demande davantage.
 *
 * Les messages des erreurs levées sont construits ici, sans reprendre celui
 * de nodemailer : BullMQ les conserve dans Redis (`failedReason`) et le texte
 * d'origine peut citer des adresses.
 */
export function creerProcesseurNotificationsEmail(
  deps: DependancesProcesseur,
): (job: Job) => Promise<ResultatJobEmail> {
  const journal = deps.journal ?? journalConsole;

  return async (job: Job): Promise<ResultatJobEmail> => {
    const tentative = job.attemptsMade + 1;
    const tentativesPrevues = Math.min(
      job.opts.attempts ?? 1,
      MAX_TENTATIVES_EMAIL,
    );

    let donnees;
    try {
      donnees = validerDonneesJobEmail(job.data);
    } catch (erreur) {
      const problemes =
        erreur instanceof DonneesJobInvalidesError ? erreur.problemes : [];
      journal.error(
        `jobId=${identifiantSur(job.id)} resultat=donnees_invalides problemes=${problemes.length}`,
      );
      throw new UnrecoverableError(
        erreur instanceof DonneesJobInvalidesError
          ? erreur.message
          : 'Données du job invalides',
      );
    }

    const { eventId, payload } = donnees;
    const contexte = `eventId=${identifiantSur(eventId)} destinataires=${payload.destinataires.length}`;

    if (job.id !== eventId) {
      journal.warn(`${contexte} avertissement=jobId_different_de_eventId`);
    }
    if (job.opts.attempts !== MAX_TENTATIVES_EMAIL) {
      journal.warn(
        `${contexte} avertissement=options_reessai_hors_contrat attempts=${job.opts.attempts ?? 1}`,
      );
    }

    let resultat: ResultatEnvoi;
    try {
      resultat = await deps.envoyeur.envoyer({ eventId, ...payload });
    } catch (erreur) {
      const classee = classerErreurSmtp(erreur);
      const detail = decrireErreurSmtp(classee);

      if (classee.classe === 'definitive') {
        journal.error(
          `${contexte} resultat=echec_definitif ${detail} tentative=${tentative}`,
        );
        throw new UnrecoverableError(
          `Échec définitif de l'envoi SMTP (${detail})`,
        );
      }
      if (tentative >= MAX_TENTATIVES_EMAIL) {
        journal.error(
          `${contexte} resultat=echec_transitoire_abandon ${detail} tentative=${tentative}/${MAX_TENTATIVES_EMAIL}`,
        );
        throw new UnrecoverableError(
          `Échec de l'envoi SMTP après ${tentative} tentatives (${detail})`,
        );
      }
      journal.warn(
        `${contexte} resultat=echec_transitoire ${detail} tentative=${tentative}/${tentativesPrevues}`,
      );
      throw new Error(`Échec transitoire de l'envoi SMTP (${detail})`);
    }

    journal.info(
      `${contexte} resultat=${resultat.simule ? 'journal_seulement' : 'envoye'} acceptes=${resultat.acceptes} rejetes=${resultat.rejetes} tentative=${tentative}`,
    );
    return resultat;
  };
}

export interface ConsommateurNotificationsEmail {
  worker: Worker;
  /** Ferme le worker BullMQ puis le transport SMTP. */
  fermer(): Promise<void>;
}

/**
 * Démarre le consommateur de la file `notifications-email`, ou renvoie
 * `undefined` quand les e-mails sont désactivés (EMAILS_ACTIFS=false) : aucune
 * connexion à Redis ni au serveur SMTP n'est alors ouverte.
 */
export function createNotificationsEmailWorker(
  config: ConfigEmail,
  journal: JournalEmail = journalConsole,
): ConsommateurNotificationsEmail | undefined {
  if (!config.actif) {
    journal.info(
      'e-mails désactivés (EMAILS_ACTIFS=false) : consommateur non démarré',
    );
    return undefined;
  }

  const envoyeur =
    config.mode === 'journal'
      ? creerEnvoyeurJournal()
      : creerEnvoyeurSmtp(config.smtp);
  journal.info(`consommateur démarré (mode=${config.mode})`);

  const worker = new Worker(
    NOTIFICATIONS_EMAIL_QUEUE_NAME,
    creerProcesseurNotificationsEmail({ envoyeur, journal }),
    { connection: redisConnection },
  );

  return {
    worker,
    async fermer() {
      try {
        await worker.close();
      } finally {
        envoyeur.fermer();
      }
    },
  };
}
