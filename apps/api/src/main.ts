import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger, VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { type ConfigServeurHttp, reglerServeurHttp } from './config/serveur-http.config';
import { migrationsEnAttente } from './database/prisma/migrations-en-attente';
import { PrismaService } from './database/prisma/prisma.service';
import type { ConfigLimitation } from './limitation/limitation.config';
import { ENTETE_REQUETE } from './observabilite/contexte-requete';
import { JournalApi } from './observabilite/journal-api';
import { MesuresHttp } from './observabilite/mesures-http';
import type { ConfigObservabilite } from './observabilite/observabilite.config';
import { suivreRequetes } from './observabilite/suivi-requetes.middleware';

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
    bufferLogs: true,
  });

  // ── Journaux et suivi des requêtes ──────────────────────────────────────────
  // Avant tout autre middleware : une requête refusée est suivie aussi.
  const observabilite = app.get(ConfigService).getOrThrow<ConfigObservabilite>('observabilite');
  app.useLogger(new JournalApi(observabilite.format));
  app.use(suivreRequetes(observabilite, app.get(MesuresHttp, { strict: false })));

  // ── Migrations ──────────────────────────────────────────────────────────────
  // Appliquées à la main en production : avec un déploiement automatique, le
  // code pourrait précéder le schéma. L'API refuse alors de démarrer et
  // l'hébergeur garde la version précédente en ligne.
  if (process.env.NODE_ENV === 'production') {
    const enAttente = await migrationsEnAttente(app.get(PrismaService));
    if (enAttente.length > 0) {
      logger.error(
        `Démarrage refusé : ${enAttente.length} migration(s) à appliquer avant ce déploiement ` +
          `(prisma migrate deploy) : ${enAttente.join(', ')}`,
      );
      // Journaux gardés en mémoire (bufferLogs) : perdus sans cet appel.
      app.flushLogs();
      process.exit(1);
    }
  }

  // ── Proxys de confiance ─────────────────────────────────────────────────────
  // `X-Forwarded-For` n'est lu que s'il vient d'une adresse déclarée
  // (PROXYS_DE_CONFIANCE) ; sinon l'IP retenue est celle de la connexion.
  const { proxysDeConfiance } = app.get(ConfigService).getOrThrow<ConfigLimitation>('limitation');
  app.set('trust proxy', proxysDeConfiance.length > 0 ? proxysDeConfiance : false);
  if (process.env.NODE_ENV === 'production' && proxysDeConfiance.length === 0) {
    logger.warn(
      'PROXYS_DE_CONFIANCE est vide : derrière un proxy inverse, tous les utilisateurs ' +
        "partageraient les quotas de l'adresse du proxy.",
    );
  }

  // ── Sécurité : Headers HTTP ─────────────────────────────────────────────────
  app.use(helmet());

  // ── Cookie parser ───────────────────────────────────────────────────────────
  app.use(cookieParser());

  // ── CORS ────────────────────────────────────────────────────────────────────
  app.enableCors({
    origin: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: [ENTETE_REQUETE, 'Retry-After'],
    credentials: true,
  });

  // ── Préfixe global et versioning URI ────────────────────────────────────────
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // ── Filtre d'exceptions global ──────────────────────────────────────────────
  // Intercepte les erreurs Prisma, les HttpException et tout le reste
  app.useGlobalFilters(new AllExceptionsFilter());

  // ── Validation globale des DTOs ─────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // ── Documentation Swagger ────────────────────────────────────────────────────
  // Disponible en development ET en staging (pas en production)
  if (process.env.NODE_ENV !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('ISSEG Platform — API')
      .setDescription(
        '## Documentation de l\'API REST de la plateforme universitaire ISSEG\n\n' +
        '### Authentification\n' +
        '1. Appelez `POST /api/v1/auth/login` avec vos identifiants\n' +
        '2. Copiez la valeur `accessToken` reçue\n' +
        '3. Cliquez sur le bouton **Authorize 🔒** ci-dessus et collez : `Bearer <accessToken>`\n' +
        '4. Toutes les routes protégées seront automatiquement authentifiées\n\n' +
        '### Limitation des requêtes\n' +
        'Quotas par utilisateur connecté, par compte pour la connexion et par IP sinon. ' +
        'Au-delà : `429` avec `Retry-After` (secondes).',
      )
      .setVersion('1.0')
      .setContact('ISSEG Platform', '', 'support@isseg.edu')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Coller ici le accessToken obtenu via POST /api/v1/auth/login',
          name: 'Authorization',
          in: 'header',
        },
        'JWT',
      )
      .addTag('Authentification', 'Login, refresh de tokens, profil courant, déconnexion')
      .addTag('Utilisateurs', 'Gestion des comptes utilisateurs')
      .addTag('Rôles & Permissions', 'Gestion du RBAC')
      .addTag('Étudiants', 'Profils et données académiques des étudiants')
      .addTag('Inscriptions', 'Gestion des inscriptions et dossiers scolaires')
      .addTag('Finance', 'Frais de scolarité et transactions')
      .addTag('Pédagogie', 'Cours, évaluations et notes')
      .addTag('Portail Parent', 'Carnets de suivi et messagerie')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);

    SwaggerModule.setup('api/docs', app, document, {
      customSiteTitle: 'ISSEG API — Swagger UI',
      swaggerOptions: {
        persistAuthorization: true,          // conserve le token entre les rechargements
        displayOperationId: false,
        defaultModelsExpandDepth: 2,
        defaultModelExpandDepth: 2,
        docExpansion: 'list',                // 'none' | 'list' | 'full'
        filter: true,                        // barre de recherche dans Swagger UI
        showRequestDuration: true,           // affiche le temps de réponse
        tryItOutEnabled: true,               // bouton "Try it out" ouvert par défaut
      },
    });

    logger.log('Swagger UI disponible sur http://localhost:3001/api/docs');
    logger.log('JSON OpenAPI     disponible sur http://localhost:3001/api/docs-json');
  }

  // ── Arrêt propre ────────────────────────────────────────────────────────────
  app.enableShutdownHooks();

  reglerServeurHttp(
    app.getHttpServer(),
    app.get(ConfigService).getOrThrow<ConfigServeurHttp>('serveurHttp'),
  );

  const port = process.env.PORT ?? 3001;
  await app.listen(port);
  logger.log(`ISSEG API démarrée sur http://localhost:${port}/api/v1`);
}

bootstrap();
