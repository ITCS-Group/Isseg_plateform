import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { createHash, timingSafeEqual } from 'crypto';
import { ROUTE_PUBLIQUE } from './public.decorator';

export const EN_TETE_SECRET = 'x-service-token';

/** Empreinte de longueur fixe : `timingSafeEqual` exige deux tampons de même taille. */
function empreinte(valeur: string): Buffer {
  return createHash('sha256').update(valeur, 'utf8').digest();
}

/**
 * Garde globale : toute route (sauf celles marquées `@Public()`) exige
 * l'en-tête `X-Service-Token` égal à MOODLE_SERVICE_SECRET. Seul le worker
 * connaît ce secret. La comparaison se fait en temps constant (sur les
 * empreintes SHA-256, pour ne pas révéler la longueur du secret).
 */
@Injectable()
export class ServiceTokenGuard implements CanActivate {
  private readonly empreinteSecret: Buffer;

  constructor(
    private readonly reflector: Reflector,
    config: ConfigService,
  ) {
    const secret = config.get<string>('serviceSecret');
    if (!secret) {
      throw new Error('MOODLE_SERVICE_SECRET absent : ConfigModule non chargé.');
    }
    this.empreinteSecret = empreinte(secret);
  }

  canActivate(context: ExecutionContext): boolean {
    const publique = this.reflector.getAllAndOverride<boolean>(ROUTE_PUBLIQUE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (publique) return true;

    const requete = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | string[] | undefined> }>();
    const recu = requete.headers[EN_TETE_SECRET];
    // Un en-tête répété arrive sous forme de tableau : refusé.
    if (typeof recu !== 'string' || recu.length === 0) {
      throw new UnauthorizedException('En-tête X-Service-Token absent.');
    }
    if (!timingSafeEqual(empreinte(recu), this.empreinteSecret)) {
      throw new UnauthorizedException('En-tête X-Service-Token invalide.');
    }
    return true;
  }
}
