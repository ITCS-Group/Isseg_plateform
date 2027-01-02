import { listConfigIssues } from '../config/env.validation';
import {
  lireConfigOutbox,
  lireConfigRedis,
  listerAnomaliesConfigOutbox,
  OUTBOX_DELAI_REPRISE_MS_DEFAUT,
  OUTBOX_INTERVALLE_MS_DEFAUT,
  OUTBOX_TAILLE_LOT_DEFAUT,
  OUTBOX_TENTATIVES_MAX_DEFAUT,
} from './outbox.config';

describe("Configuration du relais d'outbox", () => {
  it('relais désactivé par défaut, valeurs par défaut sans aucune variable', () => {
    expect(lireConfigOutbox({})).toEqual({
      relaisActif: false,
      intervalleMs: OUTBOX_INTERVALLE_MS_DEFAUT,
      tailleLot: OUTBOX_TAILLE_LOT_DEFAUT,
      tentativesMax: OUTBOX_TENTATIVES_MAX_DEFAUT,
      delaiRepriseMs: OUTBOX_DELAI_REPRISE_MS_DEFAUT,
    });
    expect(lireConfigRedis({})).toEqual({ host: 'localhost', port: 6379 });
    expect(listerAnomaliesConfigOutbox({})).toEqual([]);
  });

  it('lit des valeurs valides', () => {
    const env = {
      OUTBOX_RELAIS_ACTIF: 'TRUE',
      OUTBOX_INTERVALLE_MS: '2000',
      OUTBOX_TAILLE_LOT: '20',
      OUTBOX_TENTATIVES_MAX: '4',
      OUTBOX_DELAI_REPRISE_MS: '600000',
      OUTBOX_REVEIL_WORKER_URL: 'https://worker.isseg.test/health',
      REDIS_HOST: 'redis',
      REDIS_PORT: '6380',
      REDIS_PASSWORD: 'mdp',
      REDIS_TLS: 'True',
    };
    expect(listerAnomaliesConfigOutbox(env)).toEqual([]);
    expect(lireConfigOutbox(env)).toEqual({
      relaisActif: true,
      intervalleMs: 2_000,
      tailleLot: 20,
      tentativesMax: 4,
      delaiRepriseMs: 600_000,
      reveilWorkerUrl: 'https://worker.isseg.test/health',
    });
    expect(lireConfigRedis(env)).toEqual({ host: 'redis', port: 6380, password: 'mdp', tls: true });
  });

  it('refuse les valeurs invalides, dans tous les environnements, sans afficher la valeur', () => {
    const env = {
      NODE_ENV: 'development',
      OUTBOX_RELAIS_ACTIF: 'oui',
      OUTBOX_INTERVALLE_MS: '10',
      OUTBOX_TAILLE_LOT: '1e3',
      OUTBOX_TENTATIVES_MAX: '0',
      OUTBOX_DELAI_REPRISE_MS: '1000',
      OUTBOX_REVEIL_WORKER_URL: 'https://u:p@worker.isseg.test',
      REDIS_PORT: '70000',
      REDIS_TLS: 'oui',
    };
    expect(listerAnomaliesConfigOutbox(env)).toEqual([
      'OUTBOX_RELAIS_ACTIF : true ou false attendu',
      'OUTBOX_INTERVALLE_MS : entier attendu entre 500 et 3600000',
      'OUTBOX_TAILLE_LOT : entier attendu entre 1 et 500',
      'OUTBOX_TENTATIVES_MAX : entier attendu entre 1 et 50',
      'OUTBOX_DELAI_REPRISE_MS : entier attendu entre 30000 et 86400000',
      'OUTBOX_REVEIL_WORKER_URL : URL http(s) sans identifiants attendue',
      'REDIS_PORT : entier attendu entre 1 et 65535',
      'REDIS_TLS : true ou false attendu',
    ]);
  });

  it("refuse en production un REDIS_PASSWORD d'exemple", () => {
    expect(
      listerAnomaliesConfigOutbox({ NODE_ENV: 'production', REDIS_PASSWORD: 'CHANGE_ME_REDIS' }),
    ).toEqual(["REDIS_PASSWORD : valeur d'exemple non remplacée"]);
    expect(
      listerAnomaliesConfigOutbox({ NODE_ENV: 'development', REDIS_PASSWORD: 'CHANGE_ME_REDIS' }),
    ).toEqual([]);
  });

  it('est branchée sur la validation du démarrage', () => {
    expect(listConfigIssues({ OUTBOX_RELAIS_ACTIF: 'peut-etre' })).toContain(
      'OUTBOX_RELAIS_ACTIF : true ou false attendu',
    );
  });
});
