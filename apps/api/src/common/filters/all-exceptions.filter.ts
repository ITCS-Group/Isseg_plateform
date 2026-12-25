import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { resumePrisma } from '../../database/prisma/resume-prisma';
import { requeteEnCours } from '../../observabilite/contexte-requete';

/**
 * Filtre global interceptant toutes les exceptions non gérées.
 *
 * Ordre de traitement :
 *  1. HttpException (NestJS natif) → passe telle quelle
 *  2. PrismaClientKnownRequestError → mappée en HTTP lisible
 *  3. PrismaClientValidationError  → 400 Bad Request
 *  4. Tout le reste               → 500 sans détails techniques
 *
 * Une indisponibilité passagère (base injoignable, pool de connexions saturé,
 * interblocage, requête interrompue par un délai) répond 503 avec un
 * en-tête Retry-After : le client sait qu'il peut réessayer, ce qui n'est pas
 * le cas d'un 400 (réseau lent ou charge, voir « Contraintes réseau »).
 * L'API ne rejoue jamais elle-même une opération.
 */
/** Délai indiqué au client (en-tête Retry-After) après un 503. */
export const DELAI_REESSAI_SECONDES = 5;

const MESSAGE_SURCHARGE = 'Service momentanément surchargé, réessayez dans quelques instants';
const MESSAGE_COUPURE =
  "Connexion à la base interrompue : vérifiez si l'opération a été enregistrée avant de la refaire";

/** Erreurs Prisma passagères, l'opération n'ayant pas été enregistrée. */
const PRISMA_SURCHARGE = new Set([
  'P1001', // Serveur injoignable
  'P1002', // Serveur trop lent à répondre
  'P1008', // Délai d'opération dépassé
  'P2024', // Délai dépassé pour obtenir une connexion du pool
  'P2028', // Transaction démarrée trop tard ou expirée (attente d'un verrou, charge)
  'P2034', // Conflit d'écriture ou interblocage
]);

/**
 * Codes PostgreSQL passagers. Prisma ne traduit pas la plupart d'entre eux :
 * un interblocage arrive en `P2010` (SQL brut) ou sans code (requête Prisma).
 */
const POSTGRES_SURCHARGE = new Set([
  '40001', // Conflit de sérialisation
  '40P01', // Interblocage
  '53300', // Trop de connexions
  '55P03', // Verrou non obtenu
  '57014', // Délai d'exécution dépassé (statement_timeout)
  '57P03', // Base en cours de démarrage
]);
/** Connexion coupée en cours d'opération : le résultat est inconnu. */
const POSTGRES_COUPURE = new Set(['25P03', '57P01', '57P02']);

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    const { status, message } = this.resolve(exception, request.method);

    if (status === HttpStatus.SERVICE_UNAVAILABLE) {
      response.setHeader('Retry-After', String(DELAI_REESSAI_SECONDES));
    }
    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      message,
      // À communiquer au support : retrouve la requête dans les journaux.
      requestId: requeteEnCours(),
    });
  }

  // ── Résolution de l'exception ──────────────────────────────────────────────

  private resolve(exception: unknown, methode?: string): { status: number; message: string | string[] } {
    // 1. HttpException NestJS — on passe la réponse telle quelle
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      const message =
        typeof response === 'string'
          ? response
          : (response as { message?: string | string[] }).message ?? exception.message;

      return { status: exception.getStatus(), message };
    }

    // 2. Erreur Prisma connue (contraintes, enregistrement absent…)
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return this.indisponibilite(exception, methode) ?? this.handlePrismaKnown(exception);
    }
    if (exception instanceof Prisma.PrismaClientUnknownRequestError) {
      const passagere = this.indisponibilite(exception, methode);
      if (passagere) return passagere;
    }

    // 3. Erreur Prisma de validation (mauvais type passé à l'ORM)
    if (exception instanceof Prisma.PrismaClientValidationError) {
      this.logger.warn(`Données refusées par Prisma : ${resumePrisma(exception.message)}`);
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'Données invalides transmises à la base de données',
      };
    }

    // 4. Erreur de connexion DB
    if (exception instanceof Prisma.PrismaClientInitializationError) {
      this.logger.error(`Connexion à la base impossible : ${resumePrisma(exception.message)}`);
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'Service temporairement indisponible',
      };
    }

    // 5. Erreur inattendue — on log le stack mais on n'expose rien au client
    this.logger.error(
      'Exception non gérée',
      exception instanceof Error ? exception.stack : String(exception),
    );

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Une erreur interne est survenue',
    };
  }

  // ── Indisponibilités passagères de la base ─────────────────────────────────

  /** 503 si l'erreur est passagère, `null` si c'est une vraie erreur. */
  private indisponibilite(
    e: Prisma.PrismaClientKnownRequestError | Prisma.PrismaClientUnknownRequestError,
    methode?: string,
  ): { status: number; message: string } | null {
    const code = 'code' in e ? e.code : undefined;
    const postgres =
      code === 'P2010'
        ? String(e instanceof Prisma.PrismaClientKnownRequestError ? e.meta?.code : '')
        : (/PostgresError \{ code: "([0-9A-Z]{5})"/.exec(e.message)?.[1] ?? '');

    const coupure = code === 'P1017' || POSTGRES_COUPURE.has(postgres);
    if (!coupure && !PRISMA_SURCHARGE.has(code ?? '') && !POSTGRES_SURCHARGE.has(postgres)) {
      return null;
    }
    this.logger.warn(`Base indisponible : ${[code, postgres].filter(Boolean).join(' ')} — ${resumePrisma(e.message)}`);
    // Une lecture se refait sans risque ; une écriture a pu être enregistrée.
    const lecture = methode === 'GET' || methode === 'HEAD';
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      message: coupure && !lecture ? MESSAGE_COUPURE : MESSAGE_SURCHARGE,
    };
  }

  // ── Mapping des codes d'erreur Prisma ─────────────────────────────────────

  private handlePrismaKnown(
    e: Prisma.PrismaClientKnownRequestError,
  ): { status: number; message: string } {
    switch (e.code) {
      case 'P2002': // Unique constraint
        return {
          status: HttpStatus.CONFLICT,
          message: 'Cette valeur est déjà utilisée (contrainte d\'unicité)',
        };
      case 'P2025': // Record not found
        return { status: HttpStatus.NOT_FOUND, message: 'Ressource introuvable' };
      case 'P2003': // Foreign key constraint
        return {
          status: HttpStatus.BAD_REQUEST,
          message: 'Référence invalide (contrainte de clé étrangère)',
        };
      case 'P2014': // Relation violation
        return {
          status: HttpStatus.BAD_REQUEST,
          message: 'Violation de relation entre entités',
        };
      case 'P2016': // Query interpretation error
        return { status: HttpStatus.BAD_REQUEST, message: 'Requête invalide' };
      default:
        this.logger.warn(`Code Prisma non mappé : ${e.code} — ${resumePrisma(e.message)}`);
        return { status: HttpStatus.BAD_REQUEST, message: 'Erreur de base de données' };
    }
  }
}
