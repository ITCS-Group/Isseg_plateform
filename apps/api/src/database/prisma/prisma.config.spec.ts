import { construireUrlBase, lireConfigPrisma, listerAnomaliesConfigPrisma } from './prisma.config';

describe('Configuration de l’accès à PostgreSQL (P1.2)', () => {
  const defaut = lireConfigPrisma({});
  const parametres = (url: string) => Object.fromEntries(new URL(url).searchParams);

  it('valeurs par défaut', () => {
    expect(defaut).toEqual({
      poolConnexions: 10,
      poolAttenteS: 10,
      transactionAttenteMs: 5_000,
      delaiRequeteMs: 30_000,
      delaiTransactionInactiveMs: 60_000,
      requeteLenteMs: 1_000,
    });
    expect(listerAnomaliesConfigPrisma({})).toEqual([]);
  });

  it.each([
    ['DATABASE_POOL_CONNEXIONS', '0'],
    ['DATABASE_POOL_CONNEXIONS', '201'],
    ['DATABASE_DELAI_REQUETE_MS', '30s'],
    ['DATABASE_TRANSACTION_ATTENTE_MS', '-1'],
  ])('refuse %s=%s, sans citer la valeur', (cle, valeur) => {
    const anomalies = listerAnomaliesConfigPrisma({ [cle]: valeur });
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0]).toMatch(new RegExp(`^${cle} : entier attendu`));
  });

  it('connexion directe : pool et délais SQL ajoutés, le reste de l’URL intact', () => {
    const origine = 'postgresql://api:p%40ss%2Bmot@db:5432/isseg?schema=isseg';
    const url = construireUrlBase(origine, defaut);
    expect(url.startsWith(`${origine}&`)).toBe(true);
    expect(parametres(url)).toEqual({
      schema: 'isseg',
      connection_limit: '10',
      pool_timeout: '10',
      options: '-c statement_timeout=30000 -c idle_in_transaction_session_timeout=60000',
    });
  });

  it('URL sans paramètre', () => {
    expect(construireUrlBase('postgresql://a:b@db/isseg', defaut)).toContain('/isseg?connection_limit=10&');
  });

  it('un paramètre de DATABASE_URL l’emporte', () => {
    const url = construireUrlBase('postgresql://a:b@db/isseg?connection_limit=1&options=-c%20x%3D1', defaut);
    expect(new URL(url).searchParams.getAll('connection_limit')).toEqual(['1']);
    expect(new URL(url).searchParams.getAll('options')).toEqual(['-c x=1']);
  });

  it('délais à zéro : aucune option transmise', () => {
    const config = { ...defaut, delaiRequeteMs: 0, delaiTransactionInactiveMs: 0 };
    expect(parametres(construireUrlBase('postgresql://a:b@db/isseg', config))).not.toHaveProperty('options');
  });

  it('pooler Supabase : pas de délai SQL, pgbouncer en mode transaction seulement', () => {
    const hote = 'postgresql://a:b@aws-0-eu-central-1.pooler.supabase.com';
    const session = parametres(construireUrlBase(`${hote}:5432/postgres?schema=isseg`, defaut));
    expect(session).toEqual({ schema: 'isseg', connection_limit: '10', pool_timeout: '10' });
    const transaction = parametres(construireUrlBase(`${hote}:6543/postgres`, defaut));
    expect(transaction).toEqual({ connection_limit: '10', pool_timeout: '10', pgbouncer: 'true' });
  });

  it('autre pooler déclaré par pgbouncer=true : pas de délai SQL', () => {
    const url = construireUrlBase('postgresql://a:b@pool:6432/isseg?pgbouncer=true', defaut);
    expect(parametres(url)).not.toHaveProperty('options');
  });

  it('URL illisible : transmise telle quelle', () => {
    expect(construireUrlBase('pas une url', defaut)).toBe('pas une url');
  });
});
