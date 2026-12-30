import { Inject, Injectable, Logger } from '@nestjs/common';
import { OutboxEventStatus, type Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma/prisma.service';
import { REGISTRE_OUTBOX, type RegistreOutbox, type TypeEvenementOutbox } from './outbox.evenements';
import { PUBLICATEUR_FILES, type PublicateurFiles } from './publicateur-files';

/**
 * État réel d'un envoi, traitement par le worker compris. `INDETERMINE` : remis
 * à la file, mais Redis ne répond pas.
 */
export type EtatEnvoi = 'EN_COURS' | 'REUSSI' | 'ECHEC' | 'INDETERMINE';

/** Suivi d'un envoi écrit dans l'outbox, de l'attente à son traitement. */
@Injectable()
export class SuiviEnvoisService {
  private readonly logger = new Logger(SuiviEnvoisService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REGISTRE_OUTBOX) private readonly registre: RegistreOutbox,
    @Inject(PUBLICATEUR_FILES) private readonly publicateur: PublicateurFiles,
  ) {}

  /** État du dernier envoi de ce type pour l'agrégat, `null` s'il n'y en a aucun. */
  async dernierEtat(
    aggregateId: string,
    eventType: TypeEvenementOutbox,
    payload?: Prisma.JsonFilter<'OutboxEvent'>,
  ): Promise<EtatEnvoi | null> {
    const envoi = await this.prisma.outboxEvent.findFirst({
      where: { aggregateId, eventType, payload },
      orderBy: { ordre: 'desc' },
      select: { id: true, status: true },
    });
    if (!envoi) return null;
    if (envoi.status === OutboxEventStatus.FAILED) return 'ECHEC';
    if (envoi.status !== OutboxEventStatus.PROCESSED) return 'EN_COURS';

    const file = this.registre.evenements[eventType]?.file;
    if (!file) return 'REUSSI';
    try {
      const avancement = await this.publicateur.avancement(file, envoi.id);
      // Introuvable : traité puis effacé de Redis. Un échec y resterait, ou
      // aurait déjà été reporté dans l'outbox par le relais.
      if (avancement === 'TERMINE' || avancement === 'INTROUVABLE') return 'REUSSI';
      return avancement;
    } catch {
      this.logger.warn(`Avancement de l'envoi ${envoi.id} illisible : file ${file} injoignable`);
      return 'INDETERMINE';
    }
  }
}
