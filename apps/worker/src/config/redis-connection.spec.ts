import {
  ConfigRedisInvalideError,
  REDIS_ATTENTE_REPOS_S_DEFAUT,
  REDIS_DELAI_CONNEXION_MS,
  lireAttenteRepos,
  lireConnexionRedis,
  verifierConfigRedis,
} from './redis-connection';

describe('connexion Redis du worker', () => {
  it('applique les valeurs par défaut, sans mot de passe', () => {
    expect(lireConnexionRedis({}, [])).toEqual({
      host: 'localhost',
      port: 6379,
      connectTimeout: REDIS_DELAI_CONNEXION_MS,
    });
  });

  it('transmet le mot de passe quand il est défini', () => {
    expect(
      lireConnexionRedis(
        { REDIS_HOST: 'redis', REDIS_PORT: '6380', REDIS_PASSWORD: 'secret' },
        [],
      ),
    ).toMatchObject({ host: 'redis', port: 6380, password: 'secret' });
  });

  it('ne chiffre la connexion que sur demande, certificat vérifié', () => {
    expect(lireConnexionRedis({ REDIS_TLS: 'true' }, [])).toHaveProperty(
      'tls',
      {},
    );
    expect(lireConnexionRedis({ REDIS_TLS: 'false' }, [])).not.toHaveProperty(
      'tls',
    );
  });

  it("règle l'attente d'une file vide", () => {
    expect(lireAttenteRepos({}, [])).toBe(REDIS_ATTENTE_REPOS_S_DEFAUT);
    expect(lireAttenteRepos({ REDIS_ATTENTE_REPOS_S: '60' }, [])).toBe(60);
  });

  it('refuse au démarrage un chiffrement ou une attente mal saisis', () => {
    try {
      verifierConfigRedis({ REDIS_TLS: 'oui', REDIS_ATTENTE_REPOS_S: '0' });
      throw new Error('aurait dû être refusée');
    } catch (erreur) {
      expect((erreur as ConfigRedisInvalideError).problemes).toEqual([
        'REDIS_TLS doit valoir true ou false',
        'REDIS_ATTENTE_REPOS_S doit être un entier entre 1 et 300',
      ]);
    }
  });

  it("n'impose aucun délai aux commandes, bloquantes par nature", () => {
    expect(lireConnexionRedis({}, [])).not.toHaveProperty('commandTimeout');
  });

  it("refuse un port invalide et, en production, un mot de passe d'exemple, sans citer les valeurs", () => {
    const env = {
      NODE_ENV: 'production',
      REDIS_PORT: 'abc',
      REDIS_PASSWORD: 'CHANGE_ME_REDIS',
    };
    expect(() => verifierConfigRedis(env)).toThrow(ConfigRedisInvalideError);
    try {
      verifierConfigRedis(env);
    } catch (erreur) {
      const { message, problemes } = erreur as ConfigRedisInvalideError;
      expect(problemes).toHaveLength(2);
      expect(message).not.toContain('abc');
      expect(message).not.toContain('CHANGE_ME_REDIS');
    }
  });

  it("accepte un mot de passe d'exemple hors production", () => {
    expect(() =>
      verifierConfigRedis({ REDIS_PASSWORD: 'CHANGE_ME_REDIS' }),
    ).not.toThrow();
  });
});
