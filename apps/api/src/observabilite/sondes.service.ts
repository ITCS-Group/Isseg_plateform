import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboxEventStatus } from '@prisma/client';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { PrismaService } from '../database/prisma/prisma.service';
import type { ConfigLimitation } from '../limitation/limitation.config';
import type { ConfigOutbox, ConfigRedis } from '../outbox/outbox.config';
import { FILES_OUTBOX } from '../outbox/outbox.evenements';
import { avecDelai, optionsConnexionRedis } from '../outbox/publicateur-files';
import { type EtatPool, etatPool, relever } from './attente-connexions';
import { FENETRE_MINUTES } from './mesures-http';

const DELAI_REDIS_MS = 2_000;
const INTERVALLE_RELEVE_MS = 60_000;

export interface EtatFile {
  file: string;
  /** `null` : Redis ne permet pas de lister ses clients (service géré). */
  consommateurs: number | null;
  enAttente: number;
  enCours: number;
  differes: number;
  enEchec: number;
}

/**
 * Interrogation des composants dont dépend l'API. Chaque sonde lève une erreur
 * si le composant ne répond pas ; l'interprétation revient à l'appelant.
 */
@Injectable()
export class SondesService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Observabilite');
  /** Faux : aucune fonction active n'a besoin de Redis, il n'est pas sondé. */
  readonly redisUtilise: boolean;
  /** Faux : l'API ne publie rien, l'absence de worker est normale. */
  readonly relaisActif: boolean;
  private connexion?: { redis: Redis; files: Queue[] };
  private releves: ReturnType<typeof relever>[] = [];
  private minuterie?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.relaisActif = config.getOrThrow<ConfigOutbox>('outbox').relaisActif;
    this.redisUtilise =
      this.relaisActif || config.getOrThrow<ConfigLimitation>('limitation').stockage === 'redis';
  }

  async onModuleInit(): Promise<void> {
    await this.releverAttente();
    this.minuterie = setInterval(() => void this.releverAttente(), INTERVALLE_RELEVE_MS);
    this.minuterie.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.minuterie);
    if (!this.connexion) return;
    const { redis, files } = this.connexion;
    await Promise.allSettled(files.map((file) => file.close()));
    redis.disconnect();
  }

  /** Durée d'un aller-retour, attente d'une connexion comprise. */
  async postgresql(): Promise<number> {
    const debut = performance.now();
    await this.prisma.$queryRaw`SELECT 1`;
    return Math.round(performance.now() - debut);
  }

  async pool(): Promise<EtatPool> {
    const metriques = await this.prisma.$metrics.json();
    return etatPool(metriques, this.releves[0] ?? relever(metriques));
  }

  async redis(): Promise<{ latenceMs: number; memoireOctets: number; memoireMaxOctets: number }> {
    const redis = await this.redisPret();
    const debut = performance.now();
    await avecDelai(redis.ping(), DELAI_REDIS_MS);
    const latenceMs = Math.round(performance.now() - debut);
    const info = await avecDelai(redis.info('memory'), DELAI_REDIS_MS);
    const lire = (cle: string): number =>
      Number(new RegExp(`^${cle}:(\\d+)`, 'm').exec(info)?.[1] ?? 0);
    return { latenceMs, memoireOctets: lire('used_memory'), memoireMaxOctets: lire('maxmemory') };
  }

  async files(): Promise<EtatFile[]> {
    await this.redisPret();
    return avecDelai(
      Promise.all(
        this.ouvrir().files.map(async (file) => {
          const [etats, consommateurs] = await Promise.all([
            file.getJobCounts('waiting', 'active', 'delayed', 'failed'),
            this.compterConsommateurs(file),
          ]);
          return {
            file: file.name,
            consommateurs,
            enAttente: etats.waiting ?? 0,
            enCours: etats.active ?? 0,
            differes: etats.delayed ?? 0,
            enEchec: etats.failed ?? 0,
          };
        }),
      ),
      DELAI_REDIS_MS,
    );
  }

  /** Consommateurs connectés, toutes files confondues ; `null` si inconnu. */
  async consommateurs(): Promise<number | null> {
    await this.redisPret();
    const nombres = await avecDelai(
      Promise.all(this.ouvrir().files.map((file) => this.compterConsommateurs(file))),
      DELAI_REDIS_MS,
    );
    return nombres.includes(null) ? null : nombres.reduce<number>((s, n) => s + (n ?? 0), 0);
  }

  /** Événements non aboutis ; les traités, bien plus nombreux, ne sont pas comptés. */
  async outbox() {
    const compter = (status: OutboxEventStatus) => this.prisma.outboxEvent.count({ where: { status } });
    const [enAttente, enCours, enEchec, plusAncien] = await Promise.all([
      compter(OutboxEventStatus.PENDING),
      compter(OutboxEventStatus.PROCESSING),
      compter(OutboxEventStatus.FAILED),
      this.prisma.outboxEvent.findFirst({
        where: { status: OutboxEventStatus.PENDING },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
    ]);
    return {
      relaisActif: this.relaisActif,
      enAttente,
      enCours,
      enEchec,
      attenteMaxS: plusAncien ? Math.round((Date.now() - plusAncien.createdAt.getTime()) / 1000) : 0,
    };
  }

  private async compterConsommateurs(file: Queue): Promise<number | null> {
    const clients = await file.getWorkers();
    // Redis sans CLIENT LIST : BullMQ renvoie une entrée factice, sans adresse.
    return clients.some((client) => !client.addr) ? null : clients.length;
  }

  /** Une connexion, partagée par les files et ouverte à la première sonde. */
  private ouvrir(): { redis: Redis; files: Queue[] } {
    if (!this.connexion) {
      const redis = new Redis(optionsConnexionRedis(this.config.getOrThrow<ConfigRedis>('redis')));
      // Sans écouteur, une coupure arrêterait le processus. Elle est déjà
      // visible par la sonde : inutile de journaliser chaque reconnexion.
      const ignorer = (): void => undefined;
      redis.on('error', ignorer);
      const files = Object.values(FILES_OUTBOX).map((nom) => {
        const file = new Queue(nom, { connection: redis, skipMetasUpdate: true });
        file.on('error', ignorer);
        return file;
      });
      this.connexion = { redis, files };
    }
    return this.connexion;
  }

  private async redisPret(): Promise<Redis> {
    const { redis } = this.ouvrir();
    if (redis.status !== 'ready') {
      let pret: () => void = () => undefined;
      const attente = new Promise<void>((resoudre) => redis.once('ready', (pret = resoudre)));
      await avecDelai(attente, DELAI_REDIS_MS).finally(() => redis.off('ready', pret));
    }
    return redis;
  }

  private async releverAttente(): Promise<void> {
    try {
      this.releves.push(relever(await this.prisma.$metrics.json()));
      this.releves = this.releves.slice(-(FENETRE_MINUTES + 1));
    } catch (erreur) {
      this.logger.warn(`Mesures Prisma indisponibles : ${(erreur as Error).message}`);
    }
  }
}
