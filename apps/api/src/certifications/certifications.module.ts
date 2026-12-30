import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsModule } from '../documents/documents.module';
import { CertificatsService } from './certificats.service';
import { CONFIG_CERTIFICATIONS, type ConfigCertifications } from './certifications.config';
import { CertificationsController } from './certifications.controller';
import { GestionCertificationsGuard, LectureCertificationsGuard } from './certifications.guards';
import { ParticipantsService } from './participants.service';
import { SessionsService } from './sessions.service';

/** Sessions certifiantes du Centre d'innovation pédagogique, assiduité et certificats. */
@Module({
  imports: [DocumentsModule],
  controllers: [CertificationsController],
  providers: [
    SessionsService,
    ParticipantsService,
    CertificatsService,
    LectureCertificationsGuard,
    GestionCertificationsGuard,
    {
      provide: CONFIG_CERTIFICATIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigCertifications =>
        config.getOrThrow<ConfigCertifications>('certifications'),
    },
  ],
})
export class CertificationsModule {}
