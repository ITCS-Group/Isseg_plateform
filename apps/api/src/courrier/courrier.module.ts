import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsModule } from '../documents/documents.module';
import { DiffusionsModule } from '../notifications/diffusions/diffusions.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { StorageModule } from '../storage/storage.module';
import { CONFIG_COURRIER, type ConfigCourrier } from './courrier.config';
import { CourrierController } from './courrier.controller';
import { EcritureCourrierGuard, LectureCourrierGuard } from './courrier.guards';
import { CourrierService } from './courrier.service';
import { ActesRecusController, DiffusionActesController } from './diffusion-actes/diffusion-actes.controller';
import { DiffusionActesService } from './diffusion-actes/diffusion-actes.service';
import { CONFIG_PROJETS_ACTES, type ConfigProjetsActes } from './projets-actes/projets-actes.config';
import { ModelesActesController, ProjetsActesController } from './projets-actes/projets-actes.controller';
import {
  LectureProjetActeGuard,
  RedactionProjetActeGuard,
  SignatureProjetActeGuard,
} from './projets-actes/projets-actes.guards';
import { ProjetsActesService } from './projets-actes/projets-actes.service';

/** Registres du Secrétariat central (C-01), diffusion des actes (C-02) et projets d'actes (C-03). */
@Module({
  imports: [DocumentsModule, StorageModule, DiffusionsModule, NotificationsModule],
  controllers: [
    CourrierController,
    DiffusionActesController,
    ActesRecusController,
    ModelesActesController,
    ProjetsActesController,
  ],
  providers: [
    CourrierService,
    DiffusionActesService,
    EcritureCourrierGuard,
    LectureCourrierGuard,
    ProjetsActesService,
    RedactionProjetActeGuard,
    SignatureProjetActeGuard,
    LectureProjetActeGuard,
    {
      provide: CONFIG_PROJETS_ACTES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigProjetsActes =>
        config.getOrThrow<ConfigProjetsActes>('projetsActes'),
    },
    {
      provide: CONFIG_COURRIER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigCourrier => config.getOrThrow<ConfigCourrier>('courrier'),
    },
  ],
  exports: [CourrierService],
})
export class CourrierModule {}
