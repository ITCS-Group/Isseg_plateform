import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { EtudiantModule } from '../etudiants/etudiant.module';
import { RegistrationModule } from '../registration/registration.module';
import { CONFIG_IMPORT_PARCOURSUP, type ConfigImportParcoursup } from './import-parcoursup.config';
import { ImportParcoursupController } from './import-parcoursup.controller';
import { ImportParcoursupService } from './import-parcoursup.service';

/** Import des fichiers d'export Parcoursup (chantier S-02). */
@Module({
  imports: [
    EtudiantModule,
    RegistrationModule,
    // Fichier gardé en mémoire et réception coupée au-delà de la taille
    // maximale (413). Un seul fichier, deux champs de formulaire. `parts` vaut
    // un de plus : busboy compte aussi la fin du formulaire et refuse dès que
    // la limite est atteinte.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const config = configService.getOrThrow<ConfigImportParcoursup>('importParcoursup');
        return {
          limits: { fileSize: config.tailleMaxOctets, files: 1, fields: 2, fieldSize: 128, parts: 4 },
        };
      },
    }),
  ],
  controllers: [ImportParcoursupController],
  providers: [
    ImportParcoursupService,
    {
      provide: CONFIG_IMPORT_PARCOURSUP,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        configService.getOrThrow<ConfigImportParcoursup>('importParcoursup'),
    },
  ],
})
export class ImportParcoursupModule {}
