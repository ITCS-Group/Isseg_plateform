import { isIPv6 } from 'node:net';
import { type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  getOptionsToken,
  getStorageToken,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
} from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AppareilsConnusService, COOKIE_APPAREIL } from './appareils-connus.service';
import { cleCompteur } from './cle-compteur';
import type { ConfigLimitation, NomQuota } from './limitation.config';
import type { StockageCompteurs } from './limitation.stockage';
import { QUOTA_KEY, type QuotaRoute } from './quota.decorator';

/**
 * Adresse à compter : une IPv4 vue en IPv6 est ramenée à l'IPv4 ; une IPv6
 * est ramenée à son réseau /64, dont un seul abonné peut changer d'adresse à
 * volonté.
 */
export function adresseComptee(ip: string | undefined): string {
  if (!ip) return 'inconnue';
  const ipv4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (ipv4) return ipv4[1];
  const adresse = ip.split('%')[0];
  if (!isIPv6(adresse)) return adresse;
  const [debut, fin] = adresse.toLowerCase().split('::');
  const groupes = debut ? debut.split(':') : [];
  if (fin !== undefined) {
    const suite = fin ? fin.split(':') : [];
    while (groupes.length + suite.length < 8) groupes.push('0');
    groupes.push(...suite);
  }
  return groupes
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(':');
}

/**
 * Limitation des requêtes, premier guard global.
 *
 * - Utilisateur connecté : compté par utilisateur, quelle que soit son IP. Le
 *   jeton n'est cru qu'après contrôle de sa signature ; sans jeton valide, la
 *   requête est comptée sur l'IP.
 * - Connexion : comptée par IP, par compte et IP, puis par compte. Les échecs
 *   ont leur propre compteur par IP, alimenté par `AuthController`.
 * - Connexion depuis un appareil connu du compte : comptée par appareil
 *   seulement. Un tiers qui épuise les quotas du compte ou de l'IP commune ne
 *   bloque donc pas son titulaire.
 *
 * Ce guard n'accorde aucun accès : l'authentification et les rôles restent
 * contrôlés par les guards suivants. `@Throttle` et `@SkipThrottle` ne sont
 * pas lus ici : utiliser `@QuotaRequetes`.
 */
@Injectable()
export class LimitationRequetesGuard extends ThrottlerGuard {
  protected errorMessage = 'Trop de requêtes. Réessayez dans quelques instants.';
  private readonly config: ConfigLimitation;

  constructor(
    @Inject(getOptionsToken()) options: ThrottlerModuleOptions,
    @Inject(getStorageToken()) private readonly stockage: StockageCompteurs,
    reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly configService: ConfigService,
    private readonly appareils: AppareilsConnusService,
  ) {
    super(options, stockage, reflector);
    this.config = configService.getOrThrow<ConfigLimitation>('limitation');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const quota = this.quotaRoute(context, req);
    if (quota === 'aucun') return true;

    const ip = adresseComptee(req.ip);
    if (quota === 'connexion') return this.limiterConnexion(context, req, ip);

    const utilisateur =
      quota === 'rafraichissement' ? this.porteurDuCookie(req) : this.porteurDuJeton(req);
    if (utilisateur) return this.compter(context, quota, utilisateur);
    return this.compter(context, quota === 'verification' ? quota : 'anonyme', ip);
  }

  private async limiterConnexion(context: ExecutionContext, req: Request, ip: string): Promise<boolean> {
    // Corps lu avant sa validation : seul un texte est retenu.
    const email = (req.body as { email?: unknown } | undefined)?.email;
    const appareil = this.appareils.lire(req.cookies?.[COOKIE_APPAREIL], email);
    if (appareil) return this.compter(context, 'connexionCompteIp', `appareil|${appareil.id}`);

    await this.compter(context, 'connexionIp', ip);

    const { max, fenetreMs } = this.config.quotas.connexionEchecsIp;
    const cle = cleCompteur('connexionEchecsIp', ip);
    const { totalHits, timeToExpire } = await this.stockage.lire(cle);
    if (totalHits >= max) {
      context.switchToHttp().getResponse<Response>().header('Retry-After', String(timeToExpire));
      await this.throwThrottlingException(context, {
        limit: max,
        ttl: fenetreMs,
        key: cle,
        tracker: ip,
        totalHits,
        timeToExpire,
      });
    }

    if (typeof email !== 'string') return true;
    const compte = email.trim().toLowerCase();
    // Par IP d'abord : une fois refusée, une IP n'use plus le quota du compte.
    await this.compter(context, 'connexionCompteIp', `${compte}|${ip}`);
    return this.compter(context, 'connexionCompte', compte);
  }

  private compter(context: ExecutionContext, quota: NomQuota, sujet: string): Promise<boolean> {
    const { max, fenetreMs } = this.config.quotas[quota];
    return this.handleRequest(
      context,
      max,
      fenetreMs,
      { name: 'default', limit: max, ttl: fenetreMs },
      async () => sujet,
      () => cleCompteur(quota, sujet),
    );
  }

  private quotaRoute(context: ExecutionContext, req: Request): QuotaRoute {
    return (
      this.reflector.getAllAndOverride<QuotaRoute | undefined>(QUOTA_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? (req.method === 'GET' || req.method === 'HEAD' ? 'lecture' : 'ecriture')
    );
  }

  private porteurDuJeton(req: Request): string | null {
    const [type, jeton] = (req.headers.authorization ?? '').split(' ');
    return type?.toLowerCase() === 'bearer' && jeton
      ? this.porteur(jeton, this.configService.get<string>('jwt.secret'))
      : null;
  }

  private porteurDuCookie(req: Request): string | null {
    const jeton: unknown = req.cookies?.[this.configService.get<string>('cookie.name', 'refreshToken')];
    return typeof jeton === 'string'
      ? this.porteur(jeton, this.configService.get<string>('jwt.refreshSecret'))
      : null;
  }

  /**
   * Utilisateur d'un jeton dont la signature est valide. Un jeton expiré est
   * compté à part, par utilisateur lui aussi : les sessions expirées d'un
   * campus ne doivent pas épuiser le quota anonyme de leur IP commune.
   */
  private porteur(jeton: string, secret: string | undefined): string | null {
    if (!secret) return null;
    try {
      const { sub, exp } = this.jwt.verify<{ sub?: unknown; exp?: number }>(jeton, {
        secret,
        ignoreExpiration: true,
      });
      if (typeof sub !== 'string') return null;
      return exp !== undefined && exp * 1000 <= Date.now() ? `expire|${sub}` : `utilisateur|${sub}`;
    } catch {
      return null;
    }
  }
}
