import { Injectable, Logger } from '@nestjs/common';
import { avecDelai } from '../outbox/publicateur-files';
import type { EtatComposant, SanteResponseDto } from './dto/sante.response.dto';
import { SondesService } from './sondes.service';

/** Durée pendant laquelle la même réponse est resservie : la route est publique. */
const CACHE_MS = 5_000;
const DELAI_POSTGRESQL_MS = 3_000;
/** Sans réponse au-delà, PostgreSQL n'est plus « lent » mais indisponible. */
const SILENCE_MAX_MS = 30_000;

/**
 * État des composants, sans aucun détail technique : la route est publique.
 *
 * Seul PostgreSQL rend l'API indisponible. Sans Redis ni worker, elle répond
 * toujours : les événements attendent en base et la limitation compte par
 * instance.
 */
@Injectable()
export class SanteService {
  private readonly logger = new Logger('Sante');
  private cache?: { date: number; etat: Promise<SanteResponseDto> };
  private sondePostgresql?: Promise<unknown>;
  private derniereReponse = Date.now();
  private precedent = '';

  constructor(private readonly sondes: SondesService) {}

  lire(): Promise<SanteResponseDto> {
    if (!this.cache || Date.now() - this.cache.date >= CACHE_MS) {
      this.cache = { date: Date.now(), etat: this.evaluer() };
    }
    return this.cache.etat;
  }

  private async evaluer(): Promise<SanteResponseDto> {
    const [postgresql, { redis, worker }] = await Promise.all([this.postgresql(), this.redisEtWorker()]);
    const composants = { postgresql, redis, worker };
    const degrade = Object.values(composants).some((etat) => etat === 'indisponible' || etat === 'lent');
    const statut = postgresql === 'indisponible' ? 'indisponible' : degrade ? 'degrade' : 'ok';
    this.signalerChangement(statut, composants);
    return { statut, composants };
  }

  /**
   * Un pool saturé fait attendre la sonde sans que la base soit en panne :
   * retirer l'instance du service aggraverait la charge des autres. Une seule
   * sonde à la fois, pour ne pas ajouter à la file d'attente.
   */
  private async postgresql(): Promise<EtatComposant> {
    this.sondePostgresql ??= this.sondes
      .postgresql()
      .then(() => (this.derniereReponse = Date.now()))
      .finally(() => (this.sondePostgresql = undefined));
    const sonde = this.sondePostgresql.then(
      () => 'ok' as const,
      () => 'indisponible' as const,
    );
    return avecDelai<EtatComposant>(sonde, DELAI_POSTGRESQL_MS).catch(() =>
      Date.now() - this.derniereReponse > SILENCE_MAX_MS ? 'indisponible' : 'lent',
    );
  }

  private async redisEtWorker(): Promise<{ redis: EtatComposant; worker: EtatComposant }> {
    if (!this.sondes.redisUtilise) return { redis: 'inactif', worker: 'inactif' };
    try {
      await this.sondes.redis();
    } catch {
      // Le worker ne se voit qu'à travers Redis.
      return { redis: 'indisponible', worker: this.sondes.relaisActif ? 'inconnu' : 'inactif' };
    }
    if (!this.sondes.relaisActif) return { redis: 'ok', worker: 'inactif' };
    const consommateurs = await this.sondes.consommateurs().catch(() => null);
    const worker = consommateurs === null ? 'inconnu' : consommateurs > 0 ? 'ok' : 'indisponible';
    return { redis: 'ok', worker };
  }

  private signalerChangement(statut: string, composants: SanteResponseDto['composants']): void {
    const resume = Object.entries(composants)
      .map(([nom, etat]) => `${nom}=${etat}`)
      .join(' ');
    if (resume === this.precedent) return;
    this.precedent = resume;
    if (statut === 'ok') this.logger.log(`État ok : ${resume}`);
    else this.logger.warn(`État ${statut} : ${resume}`);
  }
}
