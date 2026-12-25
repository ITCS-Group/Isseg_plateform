import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageModule } from '../../storage/storage.module';
import {
  CONFIG_AUTHENTIFICATION_DIPLOMES,
  type ConfigAuthentificationDiplomes,
} from './authentification-diplomes.config';
import { AuthentificationDiplomesController } from './authentification-diplomes.controller';
import {
  InstructionAuthentificationGuard,
  LectureAuthentificationGuard,
} from './authentification-diplomes.guards';
import { AuthentificationDiplomesService } from './authentification-diplomes.service';

/** Authentification des diplômes présentés par un tiers (chantier S-08). */
@Module({
  imports: [StorageModule],
  controllers: [AuthentificationDiplomesController],
  providers: [
    AuthentificationDiplomesService,
    InstructionAuthentificationGuard,
    LectureAuthentificationGuard,
    {
      provide: CONFIG_AUTHENTIFICATION_DIPLOMES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigAuthentificationDiplomes =>
        config.getOrThrow<ConfigAuthentificationDiplomes>('authentificationDiplomes'),
    },
  ],
})
export class AuthentificationDiplomesModule {}
