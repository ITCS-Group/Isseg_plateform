import { Module } from '@nestjs/common';
import { StorageModule } from '../../storage/storage.module';
import { PiecesDossierController, PiecesRequisesController } from './pieces-requises.controller';
import { PiecesDossierService } from './pieces-dossier.service';
import { PiecesRequisesService } from './pieces-requises.service';

/**
 * Pièces requises des dossiers d'inscription (chantier S-03) : référentiel,
 * constats sur les dossiers, scans (B-04). Le contrôle de complétude des
 * transitions vit dans le workflow (`completude.ts`).
 */
@Module({
  imports: [StorageModule],
  controllers: [PiecesRequisesController, PiecesDossierController],
  providers: [PiecesRequisesService, PiecesDossierService],
})
export class PiecesRequisesModule {}
