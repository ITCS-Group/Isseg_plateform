import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { DiffusionsModule } from '../../notifications/diffusions/diffusions.module';
import { CONFIG_INSTALLATION, type ConfigInstallation } from './installation.config';
import { InstallationController } from './installation.controller';
import { LectureInstallationGuard, SaisieInstallationGuard } from './installation.guards';
import { InstallationService } from './installation.service';

/** Installation des étudiants en section et écarts d'effectifs (chantier S-04). */
@Module({
  imports: [PerimetreModule, DiffusionsModule],
  controllers: [InstallationController],
  providers: [
    InstallationService,
    SaisieInstallationGuard,
    LectureInstallationGuard,
    {
      provide: CONFIG_INSTALLATION,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigInstallation =>
        config.getOrThrow<ConfigInstallation>('installation'),
    },
  ],
})
export class InstallationModule {}
