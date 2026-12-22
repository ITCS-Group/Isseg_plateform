import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AxiosResponse } from 'axios';
import { firstValueFrom } from 'rxjs';
import { MoodleConfig } from '../config/configuration';
import {
  assainirMessage,
  estExceptionMoodle,
  estExceptionMoodleTransitoire,
  MoodleIndisponibleException,
  MoodleRejetException,
} from './moodle-errors';
import { encodeMoodleParams, MoodleParams } from './moodle-params';

/** Sous-ensemble de la réponse de `core_webservice_get_site_info` exploité ici. */
export interface MoodleSiteInfo {
  sitename?: string;
}

/**
 * Client du protocole Web Services REST de Moodle (POST vers
 * /webservice/rest/server.php avec wstoken + wsfunction +
 * moodlewsrestformat=json).
 *
 * Garanties :
 * - délai d'expiration explicite sur chaque appel (MOODLE_TIMEOUT_MS) ;
 * - paramètres tableaux encodés au format attendu par Moodle ;
 * - exceptions Moodle renvoyées en HTTP 200 détectées et classées ;
 * - erreurs classées en transitoires (503) ou définitives (422) ;
 * - AUCUN réessai ici : c'est le worker qui réessaie les erreurs 503 ;
 * - le jeton n'apparaît ni dans l'URL, ni dans les journaux, ni dans les
 *   messages d'erreur (seul le nom de la fonction est journalisé, jamais les
 *   paramètres, qui contiennent des données personnelles).
 */
@Injectable()
export class MoodleClientService {
  private readonly logger = new Logger(MoodleClientService.name);
  private readonly moodle: MoodleConfig;

  constructor(
    private readonly http: HttpService,
    config: ConfigService,
  ) {
    const moodle = config.get<MoodleConfig>('moodle');
    if (!moodle) {
      throw new Error('Configuration Moodle absente : ConfigModule non chargé.');
    }
    this.moodle = moodle;
  }

  /**
   * Appelle une fonction du Web Service Moodle et renvoie le JSON décodé.
   * Lève `MoodleIndisponibleException` (503) ou `MoodleRejetException` (422).
   */
  async callFunction<T = unknown>(wsfunction: string, params: MoodleParams = {}): Promise<T> {
    const corps = new URLSearchParams([
      ['wstoken', this.moodle.apiKey],
      ['wsfunction', wsfunction],
      ['moodlewsrestformat', 'json'],
      ...encodeMoodleParams(params),
    ]);
    const debut = Date.now();

    let reponse: AxiosResponse<unknown>;
    try {
      reponse = await firstValueFrom(
        this.http.post<unknown>(`${this.moodle.baseUrl}/webservice/rest/server.php`, corps.toString(), {
          timeout: this.moodle.timeoutMs,
          // Double sécurité : le `timeout` d'axios ne couvre pas toujours la
          // phase de connexion ; le signal coupe la requête quoi qu'il arrive.
          signal: AbortSignal.timeout(this.moodle.timeoutMs),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          // Les statuts HTTP sont classés ici, pas par axios.
          validateStatus: () => true,
          // Une redirection signale une URL mal configurée : ne pas la suivre
          // (axios la rejouerait en GET, sans corps).
          maxRedirects: 0,
        }),
      );
    } catch (erreur) {
      throw this.erreurReseau(wsfunction, erreur, Date.now() - debut);
    }

    const duree = Date.now() - debut;
    const { status, data } = reponse;

    if (status >= 500 || status === 408 || status === 429) {
      this.logger.warn(`Moodle ${wsfunction} : HTTP ${status} (transitoire, ${duree} ms)`);
      throw new MoodleIndisponibleException(`Moodle a répondu HTTP ${status}.`);
    }
    if (status < 200 || status >= 300) {
      this.logger.warn(`Moodle ${wsfunction} : HTTP ${status} (définitif, ${duree} ms)`);
      throw new MoodleRejetException(
        `HTTP_${status}`,
        `Moodle a répondu HTTP ${status} : vérifier MOODLE_BASE_URL.`,
      );
    }

    if (estExceptionMoodle(data)) {
      const code = data.errorcode ?? data.exception ?? 'inconnu';
      const message = assainirMessage(data.message ?? 'Exception Moodle sans message.', [
        this.moodle.apiKey,
      ]);
      if (estExceptionMoodleTransitoire(data)) {
        this.logger.warn(`Moodle ${wsfunction} : exception ${code} (transitoire, ${duree} ms)`);
        throw new MoodleIndisponibleException(`Moodle temporairement indisponible (${code}).`);
      }
      this.logger.warn(`Moodle ${wsfunction} : exception ${code} (définitive, ${duree} ms)`);
      throw new MoodleRejetException(code, message);
    }

    // Le protocole REST renvoie toujours du JSON (au minimum `null`) : une
    // chaîne signale une page HTML intermédiaire (proxy, maintenance).
    if (typeof data === 'string' && data.trim() !== '' && data.trim() !== 'null') {
      this.logger.warn(`Moodle ${wsfunction} : réponse non JSON (transitoire, ${duree} ms)`);
      throw new MoodleIndisponibleException('Moodle a renvoyé une réponse non JSON.');
    }

    this.logger.log(`Moodle ${wsfunction} : succès (${duree} ms)`);
    return (data === '' || data === 'null' ? null : data) as T;
  }

  /**
   * Vérifie connectivité + authentification via la fonction d'introspection
   * standard (`core_webservice_get_site_info`, aucune donnée métier).
   */
  async ping(): Promise<MoodleSiteInfo> {
    return this.callFunction<MoodleSiteInfo>('core_webservice_get_site_info');
  }

  private erreurReseau(wsfunction: string, erreur: unknown, duree: number): MoodleIndisponibleException {
    // Ne jamais journaliser l'objet d'erreur axios : il contient la
    // configuration de la requête, donc le corps avec le jeton.
    const code =
      erreur && typeof erreur === 'object' && 'code' in erreur && typeof erreur.code === 'string'
        ? erreur.code
        : 'INCONNU';
    const nom =
      erreur && typeof erreur === 'object' && 'name' in erreur && typeof erreur.name === 'string'
        ? erreur.name
        : '';
    const delaiDepasse =
      code === 'ECONNABORTED' ||
      code === 'ETIMEDOUT' ||
      code === 'ERR_CANCELED' ||
      nom === 'TimeoutError' ||
      nom === 'AbortError' ||
      nom === 'CanceledError';

    if (delaiDepasse) {
      this.logger.warn(`Moodle ${wsfunction} : délai dépassé (${duree} ms, transitoire)`);
      return new MoodleIndisponibleException(
        `Délai d'expiration dépassé (${this.moodle.timeoutMs} ms) lors de l'appel à Moodle.`,
      );
    }
    this.logger.warn(`Moodle ${wsfunction} : erreur réseau ${code} (transitoire)`);
    return new MoodleIndisponibleException(`Moodle injoignable (erreur réseau ${code}).`);
  }
}
