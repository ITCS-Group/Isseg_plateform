import { isIP } from 'node:net';

/**
 * Limitation des requêtes : quotas, stockage des compteurs et proxys de
 * confiance (audit du 25/12/2026, P0.2).
 *
 * Même organisation que `outbox/outbox.config.ts` : `lireConfigLimitation`
 * construit la configuration, `listerAnomaliesConfigLimitation` refuse au
 * démarrage une valeur mal saisie, dans tous les environnements. Aucun quota
 * ne peut être désactivé (minimum 1).
 *
 * Un campus entier peut sortir par une seule adresse IP. Les quotas par IP
 * sont donc larges, et la protection fine porte sur l'utilisateur ou sur le
 * compte visé.
 */

const MINUTE_MS = 60_000;

/** Un quota : nombre maximal de requêtes par fenêtre. */
export interface Quota {
  max: number;
  fenetreMs: number;
}

/**
 * Quotas, variable d'environnement et valeur par défaut. Les valeurs sont des
 * choix techniques de départ, à ajuster d'après l'usage réel.
 */
const QUOTAS = {
  /** Lectures d'un utilisateur connecté (GET), toutes routes confondues. */
  lecture: { cle: 'LIMITE_LECTURE_PAR_MINUTE', max: 300, fenetreMs: MINUTE_MS },
  /** Écritures d'un utilisateur connecté, toutes routes confondues. */
  ecriture: { cle: 'LIMITE_ECRITURE_PAR_MINUTE', max: 120, fenetreMs: MINUTE_MS },
  /** Actions coûteuses ou à large effet (diffusion, génération, resynchronisation). */
  sensible: { cle: 'LIMITE_SENSIBLE_PAR_MINUTE', max: 30, fenetreMs: MINUTE_MS },
  /** Requêtes sans jeton valide, par IP. */
  anonyme: { cle: 'LIMITE_ANONYME_PAR_MINUTE', max: 300, fenetreMs: MINUTE_MS },
  /** Vérification publique d'un document, par IP. */
  verification: { cle: 'LIMITE_VERIFICATION_PAR_MINUTE', max: 20, fenetreMs: MINUTE_MS },
  /** Renouvellements de session d'un même utilisateur. */
  rafraichissement: { cle: 'LIMITE_RAFRAICHISSEMENT_PAR_MINUTE', max: 20, fenetreMs: MINUTE_MS },
  /** Connexions à un compte depuis une même IP. */
  connexionCompteIp: { cle: 'LIMITE_CONNEXION_COMPTE_IP_PAR_MINUTE', max: 5, fenetreMs: MINUTE_MS },
  /** Connexions à un compte, toutes IP confondues. */
  connexionCompte: { cle: 'LIMITE_CONNEXION_COMPTE_PAR_MINUTE', max: 15, fenetreMs: MINUTE_MS },
  /** Connexions depuis une même IP, tous comptes confondus. */
  connexionIp: { cle: 'LIMITE_CONNEXION_IP_PAR_MINUTE', max: 300, fenetreMs: MINUTE_MS },
  /**
   * Connexions échouées depuis une même IP, tous comptes confondus : 75 par
   * quart d'heure, soit la moyenne de l'ancienne limite (5 par minute), sans
   * compter les connexions réussies.
   */
  connexionEchecsIp: {
    cle: 'LIMITE_CONNEXION_ECHECS_IP_PAR_QUART_HEURE',
    max: 75,
    fenetreMs: 15 * MINUTE_MS,
  },
  /**
   * Échecs d'un appareil connu sur un compte verrouillé, par quart d'heure :
   * autant que ce que le verrouillage accorde à tous les autres réunis.
   */
  connexionEchecsAppareil: {
    cle: 'LIMITE_CONNEXION_ECHECS_APPAREIL_PAR_QUART_HEURE',
    max: 5,
    fenetreMs: 15 * MINUTE_MS,
  },
} as const;

const QUOTA_MAX = 100_000;
const APPAREIL_CONNU_JOURS_DEFAUT = 90;
const APPAREIL_CONNU_JOURS_MAX = 365;

export type NomQuota = keyof typeof QUOTAS;
export type StockageLimitation = 'memoire' | 'redis';

export interface ConfigLimitation {
  stockage: StockageLimitation;
  quotas: Record<NomQuota, Quota>;
  /** Adresses autorisées à renseigner `X-Forwarded-For`. Vide : aucune. */
  proxysDeConfiance: string[];
  /** Durée pendant laquelle un appareil reste connu, en jours. 0 : fonction désactivée. */
  appareilConnuJours: number;
}

/** Plages nommées comprises par Express (`trust proxy`). */
const PLAGES_NOMMEES = ['loopback', 'linklocal', 'uniquelocal'];
/** Préfixe le plus large accepté : 10.0.0.0/8 et fc00::/7. */
const PREFIXE_MIN = { 4: 8, 6: 7 } as const;

function lire(env: Record<string, unknown>, cle: string): string {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : '';
}

function lireQuota(valeur: string): number | null {
  if (!/^\d+$/.test(valeur)) return null;
  const nombre = Number(valeur);
  return nombre >= 1 && nombre <= QUOTA_MAX ? nombre : null;
}

function lireJours(valeur: string): number | null {
  return /^\d+$/.test(valeur) && Number(valeur) <= APPAREIL_CONNU_JOURS_MAX ? Number(valeur) : null;
}

function lireListe(env: Record<string, unknown>, cle: string): string[] {
  return lire(env, cle)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

/** Adresse IP, plage CIDR assez étroite ou plage nommée. */
function proxyValide(valeur: string): boolean {
  if (PLAGES_NOMMEES.includes(valeur)) return true;
  const [adresse, prefixe, ...reste] = valeur.split('/');
  const version = isIP(adresse);
  if ((version !== 4 && version !== 6) || reste.length > 0) return false;
  if (prefixe === undefined) return true;
  if (!/^\d{1,3}$/.test(prefixe)) return false;
  return Number(prefixe) >= PREFIXE_MIN[version] && Number(prefixe) <= (version === 4 ? 32 : 128);
}

export function lireConfigLimitation(env: Record<string, unknown>): ConfigLimitation {
  const stockage = lire(env, 'LIMITATION_STOCKAGE').toLowerCase();
  const parDefaut: StockageLimitation = env.NODE_ENV === 'production' ? 'redis' : 'memoire';
  return {
    stockage: stockage === 'redis' || stockage === 'memoire' ? stockage : parDefaut,
    quotas: Object.fromEntries(
      Object.entries(QUOTAS).map(([nom, { cle, max, fenetreMs }]) => [
        nom,
        { max: lireQuota(lire(env, cle)) ?? max, fenetreMs },
      ]),
    ) as Record<NomQuota, Quota>,
    proxysDeConfiance: lireListe(env, 'PROXYS_DE_CONFIANCE').filter(proxyValide),
    appareilConnuJours: lireJours(lire(env, 'APPAREIL_CONNU_JOURS')) ?? APPAREIL_CONNU_JOURS_DEFAUT,
  };
}

/** Anomalies bloquantes, une entrée par problème, sans valeur. */
export function listerAnomaliesConfigLimitation(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  const stockage = lire(env, 'LIMITATION_STOCKAGE').toLowerCase();
  if (stockage !== '' && stockage !== 'redis' && stockage !== 'memoire') {
    anomalies.push('LIMITATION_STOCKAGE : memoire ou redis attendu');
  }
  for (const { cle } of Object.values(QUOTAS)) {
    const valeur = lire(env, cle);
    if (valeur !== '' && lireQuota(valeur) === null) {
      anomalies.push(`${cle} : entier attendu entre 1 et ${QUOTA_MAX}`);
    }
  }
  if (!lireListe(env, 'PROXYS_DE_CONFIANCE').every(proxyValide)) {
    anomalies.push(
      'PROXYS_DE_CONFIANCE : adresses IP, plages CIDR (/8 au plus large en IPv4, /7 en IPv6) ' +
        'ou loopback, linklocal, uniquelocal attendus, séparés par des virgules',
    );
  }
  const jours = lire(env, 'APPAREIL_CONNU_JOURS');
  if (jours !== '' && lireJours(jours) === null) {
    anomalies.push(`APPAREIL_CONNU_JOURS : entier attendu entre 0 et ${APPAREIL_CONNU_JOURS_MAX}`);
  }
  return anomalies;
}
