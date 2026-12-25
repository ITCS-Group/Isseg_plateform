import {
  ConfigRedisInvalideError,
  REDIS_DELAI_CONNEXION_MS,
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
