import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { MarchesService } from '../marches/marches.service';
import { SubventionsService } from '../recettes/subventions.service';
import { CONFIG_ALERTES_FINANCE, type ConfigAlertesFinance } from './alertes-finance.config';

/** Premier passage peu après le démarrage : des redémarrages fréquents ne le repoussent pas sans fin. */
export const DELAI_PREMIER_PASSAGE_MS = 60_000;

/**
 * Déclenche seul les alertes de la finance : marchés dont l'étape dépasse son
 * délai, trimestres de subvention échus non reçus. Mêmes règles et mêmes
 * destinataires que `POST /marches/alertes` et `POST
 * /subventions-trimestrielles/alertes`, qui restent disponibles.
 *
 * Plusieurs instances de l'API peuvent l'activer ensemble : chaque alerte
 * n'est prise que par une seule (mise à jour conditionnelle de
 * `derniereAlerteLe`). Les traces d'audit de ce passage n'ont pas d'acteur.
 */
@Injectable()
export class AlertesFinanceService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AlertesFinanceService.name);
  private minuterie?: NodeJS.Timeout;
  private passageEnCours?: Promise<void>;
  private arrete = false;

  constructor(
    @Inject(CONFIG_ALERTES_FINANCE) private readonly config: ConfigAlertesFinance,
    private readonly marches: MarchesService,
    private readonly subventions: SubventionsService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.actives) {
      this.logger.log('Alertes de la finance non automatiques (ALERTES_FINANCE_AUTOMATIQUES=false)');
      return;
    }
    this.logger.log(`Alertes de la finance : passage toutes les ${this.config.intervalleMs / 60_000} min`);
    this.planifier(DELAI_PREMIER_PASSAGE_MS);
  }

  async onModuleDestroy(): Promise<void> {
    this.arrete = true;
    clearTimeout(this.minuterie);
    await this.passageEnCours;
  }

  /** Une panne d'un côté n'empêche pas l'autre ; le passage suivant réessaie. */
  async passer(): Promise<void> {
    await this.essayer('marchés', async () => {
      const { alertes, notifications } = await this.marches.alerter(null);
      return { alertes, notifications };
    });
    await this.essayer('subventions', async () => {
      const { trimestresAlertes, notifications } = await this.subventions.alerter(null);
      return { alertes: trimestresAlertes, notifications };
    });
  }

  private planifier(delaiMs: number): void {
    if (this.arrete) return;
    this.minuterie = setTimeout(() => void this.tourner(), delaiMs);
    this.minuterie.unref();
  }

  private async tourner(): Promise<void> {
    this.passageEnCours = this.passer();
    await this.passageEnCours;
    this.passageEnCours = undefined;
    this.planifier(this.config.intervalleMs);
  }

  private async essayer(
    domaine: string,
    alerter: () => Promise<{ alertes: number; notifications: number }>,
  ): Promise<void> {
    try {
      const { alertes, notifications } = await alerter();
      if (alertes > 0) {
        this.logger.log(`Alertes ${domaine} : ${alertes} dossier(s), ${notifications} notification(s)`);
      }
    } catch (erreur) {
      // Nom seul : le message d’une erreur Prisma cite la requête et ses valeurs.
      const motif = erreur instanceof Error ? erreur.name : 'erreur inconnue';
      this.logger.error(`Alertes ${domaine} interrompues : ${motif}`);
    }
  }
}
