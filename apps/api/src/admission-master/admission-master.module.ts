import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageModule } from '../storage/storage.module';
import { CONFIG_ADMISSION_MASTER, type ConfigAdmissionMaster } from './admission-master.config';
import { AdmissionMasterController } from './admission-master.controller';
import { DecisionAdmissionGuard, GestionAdmissionGuard, LectureAdmissionGuard } from './admission-master.guards';
import { CampagnesService } from './campagnes.service';
import { CandidaturesService } from './candidatures.service';

/** Admission en master : campagnes, candidatures, tests et décision. */
@Module({
  imports: [StorageModule],
  controllers: [AdmissionMasterController],
  providers: [
    CampagnesService,
    CandidaturesService,
    LectureAdmissionGuard,
    GestionAdmissionGuard,
    DecisionAdmissionGuard,
    {
      provide: CONFIG_ADMISSION_MASTER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigAdmissionMaster =>
        config.getOrThrow<ConfigAdmissionMaster>('admissionMaster'),
    },
  ],
})
export class AdmissionMasterModule {}
