import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, PrismaClient } from '@prisma/client';
import { type ConfigPrisma, construireUrlBase } from './prisma.config';
import { resumePrisma } from './resume-prisma';

/** Longueur maximale du texte SQL journalisé. */
const SQL_JOURNAL_MAX = 500;

const NIVEAUX_JOURNAL = [
  { emit: 'event', level: 'query' },
  { emit: 'event', level: 'warn' },
  { emit: 'event', level: 'error' },
] satisfies Prisma.LogDefinition[];

type OptionsClient = Pick<Prisma.PrismaClientOptions, 'datasourceUrl' | 'transactionOptions'> & {
  log: typeof NIVEAUX_JOURNAL;
};

@Injectable()
export class PrismaService
  extends PrismaClient<OptionsClient, 'query' | 'warn' | 'error'>
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  /** Requêtes au-delà du seuil depuis le démarrage (supervision). */
  requetesLentes = 0;

  constructor(config: ConfigService) {
    const url = config.get<string>('database.url');
    const reglages = config.getOrThrow<ConfigPrisma>('prisma');
    super({
      // Sans seuil, Prisma n'émet aucun événement par requête.
      log: reglages.requeteLenteMs > 0 ? NIVEAUX_JOURNAL : (NIVEAUX_JOURNAL.slice(1) as typeof NIVEAUX_JOURNAL),
      ...(url && { datasourceUrl: construireUrlBase(url, reglages) }),
      transactionOptions: { maxWait: reglages.transactionAttenteMs },
    });

    // Dernière ligne seulement : Prisma recopie l'appel et ses valeurs avant.
    this.$on('warn', ({ message }) => this.logger.warn(resumePrisma(message)));
    this.$on('error', ({ message }) => this.logger.warn(`Erreur Prisma : ${resumePrisma(message)}`));

    if (reglages.requeteLenteMs > 0) {
      this.$on('query', (requete) => {
        if (requete.duration >= reglages.requeteLenteMs) this.journaliserRequeteLente(requete);
      });
    }
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Connecté à la base de données PostgreSQL');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Déconnecté de la base de données');
  }

  /**
   * Texte SQL paramétré (`$1`, `$2`…) et durée. Les valeurs des paramètres
   * (`requete.params`) sont des données personnelles : jamais journalisées.
   */
  private journaliserRequeteLente({ duration, query }: Prisma.QueryEvent): void {
    this.requetesLentes += 1;
    const sql = query.length > SQL_JOURNAL_MAX ? `${query.slice(0, SQL_JOURNAL_MAX)}…` : query;
    this.logger.warn(`Requête SQL lente (${duration} ms) : ${sql}`);
  }
}
