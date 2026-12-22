import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ServiceTokenGuard } from './auth/service-token.guard';
import configuration from './config/configuration';
import { HealthController } from './health/health.controller';
import { MoodleClientModule } from './moodle-client/moodle-client.module';
import { SyncModule } from './sync/sync.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // `configuration` valide l'environnement : une variable absente ou
      // invalide fait échouer le démarrage, avec un message sans valeur.
      load: [configuration],
      envFilePath: '.env',
    }),
    MoodleClientModule,
    SyncModule,
  ],
  controllers: [HealthController],
  providers: [
    // Garde globale : toutes les routes exigent X-Service-Token, sauf @Public().
    { provide: APP_GUARD, useClass: ServiceTokenGuard },
  ],
})
export class AppModule {}
