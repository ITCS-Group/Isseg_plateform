import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import type { ConfigStockage } from '../storage/storage.config';
import { StorageModule } from '../storage/storage.module';
import { DocumentsInterneController } from './documents-interne.controller';
import { DocumentsInterneService } from './documents-interne.service';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { JetonServiceGuard } from './jeton-service.guard';
import { NumerotationService } from './numerotation.service';
import { RegistresController } from './registres.controller';
import { RegistresService } from './registres.service';

/**
 * Module transverse — Numérotation et documents générés (chantier B-06a).
 *
 * Un module métier qui produit une pièce officielle (relevé N-08,
 * attestation…) importe `DocumentsModule` et :
 * - appelle `DocumentsService.demander(tx, …)` dans sa propre transaction ;
 * - ouvre la lecture à ses utilisateurs par
 *   `DocumentsService.enregistrerRegleLecture(modele, regle)`.
 * Le PDF est produit de façon asynchrone par le worker (B-06b) et archivé
 * par le stockage (B-04). `NumerotationService` est exporté pour les pièces
 * numérotées sans PDF (ex. courrier).
 */
@Module({
  imports: [
    StorageModule,
    // Réception du PDF du worker : en mémoire, plafonnée à la taille
    // maximale du stockage, un seul fichier et le champ sha256. `parts` vaut un
    // de plus que les parties attendues : busboy compte aussi la fin du
    // formulaire et refuse dès que la limite est atteinte.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const config = configService.getOrThrow<ConfigStockage>('storage');
        return {
          limits: { fileSize: config.tailleMaxOctets, files: 1, fields: 1, fieldSize: 128, parts: 3 },
        };
      },
    }),
  ],
  controllers: [RegistresController, DocumentsController, DocumentsInterneController],
  providers: [
    NumerotationService,
    RegistresService,
    DocumentsService,
    DocumentsInterneService,
    JetonServiceGuard,
  ],
  exports: [DocumentsService, NumerotationService],
})
export class DocumentsModule {}
