/**
 * Accès à PostgreSQL : pool de connexions, délais et requêtes lentes (audit du
 * 25/12/2026, P1.2).
 *
 * Même organisation que `outbox/outbox.config.ts` : valeurs contrôlées au
 * démarrage dans tous les environnements, jamais remplacées en silence.
 *
 * Ces réglages complètent `DATABASE_URL` : un paramètre déjà présent dans
 * l'URL l'emporte toujours.
 */

const PARAMETRES = {
  /**
   * Connexions ouvertes par instance de l'API. Sans valeur explicite, Prisma
   * en ouvre 2 × processeurs + 1, donc un nombre qui dépend de la machine.
   */
  poolConnexions: { cle: 'DATABASE_POOL_CONNEXIONS', defaut: 10, min: 1, max: 200 },
  /** Attente d'une connexion libre, en secondes. Au-delà : 503. */
  poolAttenteS: { cle: 'DATABASE_POOL_ATTENTE_S', defaut: 10, min: 1, max: 120 },
  /** Attente d'une connexion pour ouvrir une transaction, en ms. Au-delà : 503. */
  transactionAttenteMs: {
    cle: 'DATABASE_TRANSACTION_ATTENTE_MS',
    defaut: 5_000,
    min: 500,
    max: 60_000,
  },
  /** Durée maximale d'une instruction SQL, en ms (0 : non réglée par l'API). */
  delaiRequeteMs: { cle: 'DATABASE_DELAI_REQUETE_MS', defaut: 30_000, min: 0, max: 600_000 },
  /**
   * Durée maximale d'une transaction inactive, en ms (0 : non réglée par
   * l'API) : libère les verrous d'une instance arrêtée brutalement. Supérieure
   * à la plus longue transaction de l'API (30 s).
   */
  delaiTransactionInactiveMs: {
    cle: 'DATABASE_DELAI_TRANSACTION_INACTIVE_MS',
    defaut: 60_000,
    min: 0,
    max: 600_000,
  },
  /** Durée à partir de laquelle une requête est journalisée, en ms (0 : jamais). */
  requeteLenteMs: { cle: 'DATABASE_REQUETE_LENTE_MS', defaut: 1_000, min: 0, max: 600_000 },
} as const;

export type ConfigPrisma = { [K in keyof typeof PARAMETRES]: number };

type Parametre = (typeof PARAMETRES)[keyof typeof PARAMETRES];

function lire(env: Record<string, unknown>, cle: string): string {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : '';
}

function lireEntier(env: Record<string, unknown>, { cle, min, max }: Parametre): number | null {
  const valeur = lire(env, cle);
  if (!/^\d+$/.test(valeur)) return null;
  const nombre = Number(valeur);
  return nombre >= min && nombre <= max ? nombre : null;
}

export function lireConfigPrisma(env: Record<string, unknown>): ConfigPrisma {
  return Object.fromEntries(
    Object.entries(PARAMETRES).map(([nom, p]) => [nom, lireEntier(env, p) ?? p.defaut]),
  ) as ConfigPrisma;
}

/** Anomalies bloquantes, une entrée par problème, sans valeur. */
export function listerAnomaliesConfigPrisma(env: Record<string, unknown>): string[] {
  return Object.values(PARAMETRES)
    .filter((p) => lire(env, p.cle) !== '' && lireEntier(env, p) === null)
    .map((p) => `${p.cle} : entier attendu entre ${p.min} et ${p.max}`);
}

/**
 * Complète l'URL de connexion avec les réglages du pool et les délais SQL.
 *
 * Derrière un pooler (Supabase, ou `pgbouncer=true`), les délais SQL ne sont
 * pas transmis : ce sont des options de session, que le pooler peut refuser ou
 * partager entre clients. Ils se règlent alors sur le rôle PostgreSQL (voir
 * `.env.example`). Le pooler Supabase en mode transaction (port 6543) exige en
 * plus `pgbouncer=true`, ajouté s'il manque.
 */
export function construireUrlBase(url: string, config: ConfigPrisma): string {
  let base: URL;
  try {
    base = new URL(url);
  } catch {
    return url; // URL illisible : Prisma signale lui-même l'erreur.
  }
  const poolerSupabase = base.hostname.endsWith('.pooler.supabase.com');
  const presents = base.searchParams;
  const ajouts: [string, string][] = [
    ['connection_limit', String(config.poolConnexions)],
    ['pool_timeout', String(config.poolAttenteS)],
  ];
  if (poolerSupabase && base.port === '6543') ajouts.push(['pgbouncer', 'true']);

  if (!poolerSupabase && presents.get('pgbouncer') !== 'true') {
    const options = [
      ['statement_timeout', config.delaiRequeteMs],
      ['idle_in_transaction_session_timeout', config.delaiTransactionInactiveMs],
    ]
      .filter(([, delai]) => delai !== 0)
      .map(([nom, delai]) => `-c ${nom}=${delai}`)
      .join(' ');
    if (options !== '') ajouts.push(['options', options]);
  }

  // Ajout en fin d'URL plutôt que réécriture : identifiants et paramètres
  // existants restent exactement ceux de DATABASE_URL.
  const suite = ajouts
    .filter(([cle]) => !presents.has(cle))
    .map(([cle, valeur]) => `${cle}=${encodeURIComponent(valeur)}`)
    .join('&');
  if (suite === '') return url;
  return `${url}${base.search === '' ? (url.endsWith('?') ? '' : '?') : '&'}${suite}`;
}
