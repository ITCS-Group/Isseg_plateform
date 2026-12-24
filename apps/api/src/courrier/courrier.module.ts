import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsModule } from '../documents/documents.module';
import { StorageModule } from '../storage/storage.module';
import { CONFIG_COURRIER, type ConfigCourrier } from './courrier.config';
import { CourrierController } from './courrier.controller';
import { EcritureCourrierGuard, LectureCourrierGuard } from './courrier.guards';
import { CourrierService } from './courrier.service';

/** Registres du Secrétariat central (chantier C-01). */
@Module({
  imports: [DocumentsModule, StorageModule],
  controllers: [CourrierController],
  providers: [
    CourrierService,
    EcritureCourrierGuard,
    LectureCourrierGuard,
    {
      provide: CONFIG_COURRIER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigCourrier => config.getOrThrow<ConfigCourrier>('courrier'),
    },
  ],
  exports: [CourrierService],
})
export class CourrierModule {}
