import { INestApplication, ValidationPipe } from '@nestjs/common';

/**
 * Réglages communs à `main.ts` et aux tests, pour que les tests exercent
 * exactement la même validation que le service en fonctionnement.
 */
export function configurerApplication(app: INestApplication): void {
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}
