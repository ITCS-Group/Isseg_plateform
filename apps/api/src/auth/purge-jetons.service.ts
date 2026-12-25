import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma/prisma.service';

const JOUR_MS = 24 * 60 * 60 * 1000;
/** Décision du 25/12/2026 : seuls les jetons expirés depuis plus de 30 jours. */
export const CONSERVATION_JOURS = 30;
/** Suppression par lots, pour ne pas verrouiller la table longtemps. */
export const TAILLE_LOT = 1_000;
/** Premier passage après le démarrage, décalé d'une instance à l'autre. */
const PREMIER_PASSAGE_MS = 60_000;

/**
 * Supprime chaque jour les refresh tokens expirés depuis plus de 30 jours.
 *
 * Un jeton expiré est toujours refusé, qu'il soit ou non en base : sa
 * suppression ne change aucune réponse. Les événements d'outbox et le journal
 * d'audit ne sont pas concernés. Plusieurs instances peuvent purger en même
 * temps sans effet indésirable.
 */
@Injectable()
export class PurgeJetonsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(PurgeJetonsService.name);
  private minuterie?: NodeJS.Timeout;
  private arrete = false;

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap(): void {
    this.planifier(PREMIER_PASSAGE_MS * (1 + Math.random() * 9));
  }

  onApplicationShutdown(): void {
    this.arrete = true;
    clearTimeout(this.minuterie);
  }

  /** Nombre de jetons supprimés. */
  async purger(): Promise<number> {
    const expiresAt = { lt: new Date(Date.now() - CONSERVATION_JOURS * JOUR_MS) };
    let total = 0;
    while (!this.arrete) {
      const lot = await this.prisma.refreshToken.findMany({
        where: { expiresAt },
        select: { id: true },
        take: TAILLE_LOT,
      });
      if (lot.length === 0) break;
      const { count } = await this.prisma.refreshToken.deleteMany({
        where: { id: { in: lot.map(({ id }) => id) }, expiresAt },
      });
      total += count;
      if (lot.length < TAILLE_LOT) break;
    }
    return total;
  }

  private planifier(delaiMs: number): void {
    if (this.arrete) return;
    this.minuterie = setTimeout(() => void this.passer(), delaiMs);
    this.minuterie.unref();
  }

  private async passer(): Promise<void> {
    try {
      const total = await this.purger();
      if (total > 0) {
        this.logger.log(`${total} jeton(s) de session expiré(s) depuis plus de ${CONSERVATION_JOURS} jours supprimé(s)`);
      }
    } catch (erreur) {
      this.logger.warn(`Purge des jetons reportée à demain : ${(erreur as Error).name}`);
    }
    this.planifier(JOUR_MS);
  }
}
