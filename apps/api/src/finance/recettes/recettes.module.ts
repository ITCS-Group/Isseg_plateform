import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsModule } from '../../documents/documents.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { StorageModule } from '../../storage/storage.module';
import { OrdresRecettesController } from './ordres-recettes.controller';
import { OrdresRecettesService } from './ordres-recettes.service';
import { CONFIG_RECETTES, type ConfigRecettes } from './recettes.config';
import {
  GestionSubventionsGuard,
  LectureRecettesGuard,
  PiecesRecettesGuard,
  RecouvrementRecettesGuard,
  SaisieRecettesGuard,
} from './recettes.guards';
import { SubventionsController } from './subventions.controller';
import { SubventionsService } from './subventions.service';

/** Ordre de recettes et suivi des subventions trimestrielles (chantier F-05). */
@Module({
  imports: [DocumentsModule, StorageModule, NotificationsModule],
  controllers: [OrdresRecettesController, SubventionsController],
  providers: [
    OrdresRecettesService,
    SubventionsService,
    SaisieRecettesGuard,
    RecouvrementRecettesGuard,
    PiecesRecettesGuard,
    LectureRecettesGuard,
    GestionSubventionsGuard,
    {
      provide: CONFIG_RECETTES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigRecettes => config.getOrThrow<ConfigRecettes>('recettes'),
    },
  ],
  exports: [SubventionsService],
})
export class RecettesModule {}
