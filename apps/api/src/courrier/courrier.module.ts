import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsModule } from '../documents/documents.module';
import { DiffusionsModule } from '../notifications/diffusions/diffusions.module';
import { StorageModule } from '../storage/storage.module';
import { CONFIG_COURRIER, type ConfigCourrier } from './courrier.config';
import { CourrierController } from './courrier.controller';
import { EcritureCourrierGuard, LectureCourrierGuard } from './courrier.guards';
import { CourrierService } from './courrier.service';
import { ActesRecusController, DiffusionActesController } from './diffusion-actes/diffusion-actes.controller';
import { DiffusionActesService } from './diffusion-actes/diffusion-actes.service';

/** Registres du Secrétariat central (chantier C-01) et diffusion des actes (C-02). */
@Module({
  imports: [DocumentsModule, StorageModule, DiffusionsModule],
  controllers: [CourrierController, DiffusionActesController, ActesRecusController],
  providers: [
    CourrierService,
    DiffusionActesService,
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
