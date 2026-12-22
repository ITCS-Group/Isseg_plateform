import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { FichiersController } from './fichiers.controller';
import { PiloteLocal } from './pilotes/pilote-local';
import { CONFIG_STOCKAGE, PILOTE_STOCKAGE, type PiloteStockage } from './pilotes/pilote-stockage';
import { PiloteSupabase } from './pilotes/pilote-supabase';
import type { ConfigStockage } from './storage.config';
import { StorageService } from './storage.service';

/** Instancie le pilote choisi par STORAGE_DRIVER. */
export function creerPiloteStockage(config: ConfigStockage): PiloteStockage {
  return config.pilote === 'supabase'
    ? new PiloteSupabase(config.supabase)
    : new PiloteLocal(config.local.repertoire);
}

/**
 * Module transverse — Stockage de fichiers (chantier B-04).
 *
 * Un module métier qui gère des pièces importe `StorageModule` et :
 * - fait déposer les fichiers par `POST /fichiers`, puis rattache l'`id`
 *   renvoyé à son objet (clé étrangère vers `FichierStocke`) ;
 * - ouvre la lecture à ses utilisateurs par
 *   `StorageService.enregistrerRegleAcces`.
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
      provide: PILOTE_STOCKAGE,
      inject: [CONFIG_STOCKAGE],
      useFactory: creerPiloteStockage,
    },
    StorageService,
  ],
  exports: [StorageService],
})
export class StorageModule {}
