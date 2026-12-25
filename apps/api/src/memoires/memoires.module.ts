import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PerimetreModule } from '../academic/perimetre/perimetre.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { StorageModule } from '../storage/storage.module';
import { CONFIG_MEMOIRES, type ConfigMemoires } from './memoires.config';
import { MemoiresController } from './memoires.controller';
import { LectureMemoiresGuard } from './memoires.guards';
import { MemoiresService } from './memoires.service';

/** Mémoires de fin d'études (chantier R-01). */
@Module({
  imports: [NotificationsModule, PerimetreModule, StorageModule],
  controllers: [MemoiresController],
  providers: [
    MemoiresService,
    LectureMemoiresGuard,
    {
      provide: CONFIG_MEMOIRES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigMemoires => config.getOrThrow<ConfigMemoires>('memoires'),
    },
  ],
})
export class MemoiresModule {}
