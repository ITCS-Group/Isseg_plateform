import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsModule } from '../documents/documents.module';
import { StorageModule } from '../storage/storage.module';
import { CONFIG_EDITIONS, type ConfigEditions } from './editions.config';
import { EditionsController } from './editions.controller';
import { DecisionEditionsGuard, GestionEditionsGuard, LectureEditionsGuard } from './editions.guards';
import { EditionsService } from './editions.service';

/** Éditions universitaires (chantier E-01). `DocumentsModule` fournit la numérotation. */
@Module({
  imports: [DocumentsModule, StorageModule],
  controllers: [EditionsController],
  providers: [
    EditionsService,
    GestionEditionsGuard,
    DecisionEditionsGuard,
    LectureEditionsGuard,
    {
      provide: CONFIG_EDITIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigEditions => config.getOrThrow<ConfigEditions>('editions'),
    },
  ],
})
export class EditionsModule {}
