import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configurerApplication } from './app.setup';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  configurerApplication(app);

  // Port dédié (distinct de apps/api, qui écoute déjà sur 3001 par défaut).
  const port = app.get(ConfigService).get<number>('port') ?? 3003;
  await app.listen(port);
  logger.log(`Moodle service démarré sur http://localhost:${port}`);
}
bootstrap();
