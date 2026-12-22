import { Controller, Get, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { MoodleClientService } from '../moodle-client/moodle-client.service';

/**
 * Connectivité : vérifie que ce service répond ET que l'instance Moodle est
 * joignable avec le jeton configuré (`core_webservice_get_site_info`).
 *
 * Route publique (sans secret de service) : elle ne renvoie donc que le nom
 * du site, jamais le reste de la réponse Moodle (compte du jeton, liste des
 * fonctions autorisées, version, URL…).
 */
@Controller()
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly moodleClient: MoodleClientService) {}

  @Public()
  @Get('health')
  async health() {
    try {
      const info = await this.moodleClient.ping();
      return {
        status: 'ok',
        moodle: {
          joignable: true,
          sitename: typeof info?.sitename === 'string' ? info.sitename : null,
        },
      };
    } catch (_erreur) {
      // Le détail est déjà journalisé (sans secret) par le client Moodle ; il
      // n'est pas renvoyé sur cette route publique.
      this.logger.warn('Moodle injoignable ou jeton refusé lors du contrôle de santé.');
      throw new ServiceUnavailableException({
        status: 'degrade',
        moodle: { joignable: false, sitename: null },
      });
    }
  }
}
