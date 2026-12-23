import { createHash, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { ConfigDocuments } from './documents.config';

/** En-tête porteur du secret partagé, comme pour moodle-service. */
export const EN_TETE_JETON_SERVICE = 'x-service-token';

function empreinte(valeur: string): Buffer {
  return createHash('sha256').update(valeur, 'utf8').digest();
}

/**
 * Authentifie le worker de génération PDF sur les routes internes des
 * documents, par le secret partagé `DOCUMENTS_SERVICE_SECRET` (en-tête
 * `X-Service-Token`). Ces routes sont `@Public()` pour le guard JWT global :
 * ce guard est leur seule protection.
 *
 * - Secret non configuré : 503, les routes internes sont fermées (les
 *   documents restent à l'état DEMANDE, rien n'est perdu).
 * - Jeton absent ou faux : 401, sans détail.
 *
 * Comparaison à temps constant sur les empreintes SHA-256 (longueurs égales
 * quelle que soit la valeur reçue).
 */
@Injectable()
export class JetonServiceGuard implements CanActivate {
  private readonly attendu: Buffer | null;

  constructor(configService: ConfigService) {
    const secret = configService.get<ConfigDocuments>('documents')?.secretService ?? null;
    this.attendu = secret ? empreinte(secret) : null;
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.attendu) {
      throw new ServiceUnavailableException(
        'Génération de documents non configurée (DOCUMENTS_SERVICE_SECRET absent)',
      );
    }
    const recu = context.switchToHttp().getRequest<Request>().headers[EN_TETE_JETON_SERVICE];
    if (typeof recu !== 'string' || recu === '' || !timingSafeEqual(empreinte(recu), this.attendu)) {
      throw new UnauthorizedException('Jeton de service invalide');
    }
    return true;
  }
}
