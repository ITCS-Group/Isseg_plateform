import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsModule } from '../../documents/documents.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { RelevesNotesModule } from '../../pedagogie/releves-notes/releves-notes.module';
import { RegularityModule } from '../regularity/regularity.module';
import { DemandesDocumentsController } from './demandes-documents.controller';
import { DemandesDocumentsService } from './demandes-documents.service';
import { DiplomesController } from './diplomes.controller';
import { DiplomesService } from './diplomes.service';
import { CONFIG_DOCUMENTS_OFFICIELS, type ConfigDocumentsOfficiels } from './documents-officiels.config';
import {
  AnnulationDiplomeGuard,
  ElaborationDiplomeGuard,
  InstructionDemandeGuard,
  LectureDemandeGuard,
  ListeDiplomesGuard,
  SignatureDirectionDiplomeGuard,
} from './documents-officiels.guards';

/**
 * Documents officiels de la Scolarité (chantier S-05) : demandes
 * d'attestation, de certificat et de relevé, diplômes. Les documents
 * numérotés sont produits par le socle B-06 (`DocumentsModule`), les relevés
 * par N-08 (`RelevesNotesModule`).
 */
@Module({
  imports: [DocumentsModule, NotificationsModule, RegularityModule, RelevesNotesModule],
  controllers: [DemandesDocumentsController, DiplomesController],
  providers: [
    DemandesDocumentsService,
    DiplomesService,
    InstructionDemandeGuard,
    LectureDemandeGuard,
    ElaborationDiplomeGuard,
    SignatureDirectionDiplomeGuard,
    AnnulationDiplomeGuard,
    ListeDiplomesGuard,
    {
      provide: CONFIG_DOCUMENTS_OFFICIELS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigDocumentsOfficiels =>
        config.getOrThrow<ConfigDocumentsOfficiels>('documentsOfficiels'),
    },
  ],
})
export class DocumentsOfficielsModule {}
