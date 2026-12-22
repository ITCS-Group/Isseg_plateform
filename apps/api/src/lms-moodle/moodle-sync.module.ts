import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ConfigMoodle } from './moodle.config';
import { CONFIG_MOODLE, MoodleSyncService } from './moodle-sync.service';

/**
 * Production des événements de synchronisation Moodle (chantier B-10b).
 *
 * Importé par les modules métier qui déclenchent une synchronisation (comptes,
 * cours-classes, inscriptions, abandons). Ne dépend que de la configuration :
 * les événements sont écrits avec le client de transaction de l'appelant.
 */
@Module({
  providers: [
    {
      provide: CONFIG_MOODLE,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => configService.getOrThrow<ConfigMoodle>('lms'),
    },
    MoodleSyncService,
  ],
  exports: [CONFIG_MOODLE, MoodleSyncService],
})
export class MoodleSyncModule {}
