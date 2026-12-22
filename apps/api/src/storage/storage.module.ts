import { Inject, Logger, Module, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { FichiersController } from './fichiers.controller';
import { PiloteLocal } from './pilotes/pilote-local';
import { PiloteS3 } from './pilotes/pilote-s3';
import {
  CONFIG_STOCKAGE,
  PILOTES_DISPONIBLES,
  type PiloteStockage,
  type PilotesDisponibles,
} from './pilotes/pilote-stockage';
import { PiloteSupabase } from './pilotes/pilote-supabase';
import type { ConfigStockage, NomPiloteStockage } from './storage.config';
import { StorageService } from './storage.service';

/**
 * Instancie les pilotes utilisables : le pilote local toujours, les pilotes
 * Supabase et S3 dès que leurs variables sont valides, quel que soit
 * STORAGE_DRIVER (les fichiers déjà déposés chez eux restent lisibles après
 * un changement de pilote). Aucun appel réseau ici : rien ne peut bloquer le
 * démarrage.
 */
export function creerPilotesDisponibles(config: ConfigStockage): PilotesDisponibles {
  const pilotes = new Map<NomPiloteStockage, PiloteStockage>([
    ['local', new PiloteLocal(config.local.repertoire)],
  ]);
  if (config.supabase) pilotes.set('supabase', new PiloteSupabase(config.supabase));
  if (config.s3) pilotes.set('s3', new PiloteS3(config.s3));
  return pilotes;
}

/**
 * Journalise, une fois au démarrage, les avertissements de configuration et
 * l'état du stockage. Jamais la valeur d'une variable.
 */
export function journaliserEtatStockage(
  config: ConfigStockage,
  pilotes: PilotesDisponibles,
  logger: Pick<Logger, 'log' | 'warn'>,
): void {
  for (const avertissement of config.avertissements) {
    logger.warn(`Configuration du stockage : ${avertissement}`);
  }
  const lecture = [...pilotes.keys()].join(', ');
  if (pilotes.has(config.pilote)) {
    logger.log(
      `Stockage de fichiers : dépôts par le pilote ${config.pilote} ; lecture possible pour : ${lecture}`,
    );
  } else {
    logger.warn(
      `Stockage de fichiers non configuré : le pilote ${config.pilote} (STORAGE_DRIVER) est ` +
        `inutilisable, les dépôts répondront 503 ; lecture possible pour : ${lecture}`,
    );
  }
}

/**
 * Module transverse — Stockage de fichiers (chantier B-04).
 *
 * Un module métier qui gère des pièces importe `StorageModule` et :
 * - fait déposer les fichiers par `POST /fichiers`, puis rattache l'`id`
 *   renvoyé à son objet (clé étrangère vers `FichierStocke`) ;
 * - ouvre la lecture à ses utilisateurs par
 *   `StorageService.enregistrerRegleAcces`.
 *
 * La configuration du stockage ne bloque jamais le démarrage de l'API (voir
 * `storage.config.ts`) : un pilote non configuré ne coupe que les routes de
 * fichiers qui en dépendent (503).
 */
@Module({
  imports: [
    // Multer garde le fichier en mémoire (pas de `dest`) et coupe la
    // réception dès que la taille maximale est dépassée (413), avant même
    // les contrôles du service. Un seul fichier et peu de champs par requête.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const config = configService.getOrThrow<ConfigStockage>('storage');
        return {
          limits: {
            fileSize: config.tailleMaxOctets,
            files: 1,
            fields: 4,
            fieldSize: 1024,
            parts: 5,
          },
        };
      },
    }),
  ],
  controllers: [FichiersController],
  providers: [
    {
      provide: CONFIG_STOCKAGE,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        configService.getOrThrow<ConfigStockage>('storage'),
    },
    {
      provide: PILOTES_DISPONIBLES,
      inject: [CONFIG_STOCKAGE],
      useFactory: creerPilotesDisponibles,
    },
    StorageService,
  ],
  exports: [StorageService],
})
export class StorageModule implements OnModuleInit {
  private readonly logger = new Logger('Stockage');

  constructor(
    @Inject(CONFIG_STOCKAGE) private readonly config: ConfigStockage,
    @Inject(PILOTES_DISPONIBLES) private readonly pilotes: PilotesDisponibles,
  ) {}

  onModuleInit(): void {
    journaliserEtatStockage(this.config, this.pilotes, this.logger);
  }
}
