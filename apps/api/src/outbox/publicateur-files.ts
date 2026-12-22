import { Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { RedisOptions } from 'ioredis';
import { type ConfigRedis, REDIS_DELAI_EXPIRATION_MS } from './outbox.config';
import type { EnveloppeJobOutbox, NomFileOutbox } from './outbox.evenements';

/** Options d'un job publié par le relais. */
export interface OptionsPublication {
  /** Identifiant du job : l'`id` de l'`OutboxEvent` (dédoublonnage BullMQ). */
  jobId: string;
  /** Tentatives de traitement par le worker (1 = aucun réessai). */
  tentatives: number;
  /** Délai initial entre deux tentatives du worker (backoff exponentiel). */
  delaiReessaiMs: number;
}

/**
 * Publication d'un job dans une file. Abstraction utilisée par le relais,
 * pour qu'il soit testable sans Redis.
 */
export interface PublicateurFiles {
  publier(
    file: NomFileOutbox,
    nomJob: string,
    donnees: EnveloppeJobOutbox,
    options: OptionsPublication,
  ): Promise<void>;
  fermer(): Promise<void>;
}

export const PUBLICATEUR_FILES = Symbol('PUBLICATEUR_FILES');

/** Conservation des jobs terminés dans Redis : 7 jours, 1 000 au plus par file. */
const CONSERVATION_JOBS_TERMINES = { age: 7 * 24 * 3600, count: 1_000 };
/** Conservation des jobs en échec définitif : 30 jours (diagnostic). */
const CONSERVATION_JOBS_ECHOUES = { age: 30 * 24 * 3600 };

/**
 * Délai maximal d'une publication, connexion comprise. Au-delà, la
 * publication est considérée en échec : le relais réessaiera plus tard, et un
 * ajout qui aboutirait malgré tout serait dédoublonné par le `jobId`.
 */
export const DELAI_PUBLICATION_MS = 2 * REDIS_DELAI_EXPIRATION_MS;

/** Rejette la promesse si elle n'est pas résolue dans le délai imparti. */
export async function avecDelai<T>(promesse: Promise<T>, delaiMs: number): Promise<T> {
  let minuterie: NodeJS.Timeout | undefined;
  const expiration = new Promise<never>((_, rejeter) => {
    minuterie = setTimeout(
      () => rejeter(new Error(`Délai de publication dépassé (${delaiMs} ms)`)),
      delaiMs,
    );
  });
  try {
    return await Promise.race([promesse, expiration]);
  } finally {
    clearTimeout(minuterie);
  }
}

/** Options de connexion ioredis : délais explicites, échec immédiat hors ligne. */
export function optionsConnexionRedis(config: ConfigRedis): RedisOptions {
  return {
    host: config.host,
    port: config.port,
    ...(config.password && { password: config.password }),
    connectTimeout: REDIS_DELAI_EXPIRATION_MS,
    commandTimeout: REDIS_DELAI_EXPIRATION_MS,
    // Producteur uniquement : une commande émise pendant une coupure échoue
    // tout de suite au lieu d'attendre en mémoire (recommandation BullMQ).
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  };
}

/**
 * Implémentation BullMQ. Les files (et donc les connexions Redis) ne sont
 * créées qu'à la première publication : tant que le relais est désactivé,
 * l'API n'ouvre aucune connexion.
 */
export class PublicateurBullMQ implements PublicateurFiles {
  private readonly logger = new Logger(PublicateurBullMQ.name);
  private readonly files = new Map<NomFileOutbox, Queue>();

  constructor(private readonly configRedis: ConfigRedis) {}

  async publier(
    file: NomFileOutbox,
    nomJob: string,
    donnees: EnveloppeJobOutbox,
    options: OptionsPublication,
  ): Promise<void> {
    await avecDelai(
      this.file(file).add(nomJob, donnees, {
        jobId: options.jobId,
        attempts: options.tentatives,
        backoff: { type: 'exponential', delay: options.delaiReessaiMs },
        removeOnComplete: CONSERVATION_JOBS_TERMINES,
        removeOnFail: CONSERVATION_JOBS_ECHOUES,
      }),
      DELAI_PUBLICATION_MS,
    );
  }

  async fermer(): Promise<void> {
    const files = [...this.files.values()];
    this.files.clear();
    await Promise.allSettled(files.map((file) => file.close()));
  }

  private file(nom: NomFileOutbox): Queue {
    let file = this.files.get(nom);
    if (!file) {
      file = new Queue(nom, { connection: optionsConnexionRedis(this.configRedis) });
      // Sans écouteur, une erreur de connexion émise par la file arrêterait le
      // processus. Le message d'ioredis ne contient pas le mot de passe.
      file.on('error', (erreur: Error) => {
        this.logger.warn(`File ${nom} : ${erreur.message}`);
      });
      this.files.set(nom, file);
    }
    return file;
  }
}
