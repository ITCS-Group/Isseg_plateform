/**
 * Configuration de l'envoi des e-mails par le worker (chantier B-05b).
 *
 * Lue et contrôlée une seule fois, au démarrage : une configuration invalide
 * empêche le worker de démarrer plutôt que de faire échouer chaque envoi.
 * Les messages d'erreur nomment les variables fautives mais ne recopient
 * jamais leur valeur (le mot de passe SMTP en particulier).
 *
 * Variables (documentées dans .env.example) :
 * - EMAILS_ACTIFS   : true / false (défaut false). À false, le consommateur
 *                     de la file `notifications-email` n'est pas démarré et
 *                     les variables SMTP ne sont pas lues.
 * - EMAILS_MODE     : smtp (défaut) ou journal. Le mode journal, réservé au
 *                     développement, n'envoie rien : il trace l'identifiant
 *                     de l'événement et le nombre de destinataires, sans
 *                     aucun contenu. Refusé avec NODE_ENV=production.
 * - EMAILS_CONCURRENCE : messages envoyés en parallèle par ce worker, 1 à 20
 *                     (défaut 3) ; chacun ouvre sa connexion SMTP.
 * - EMAILS_PAR_MINUTE : plafond de messages par minute, tous workers
 *                     confondus, 0 à 10000 (défaut 0 : aucun plafond). À
 *                     régler sur la limite du fournisseur SMTP.
 * - EMAILS_DOMAINES_EXCLUS : domaines auxquels rien n'est jamais envoyé, avec
 *                     leurs sous-domaines, séparés par des virgules (comptes
 *                     de test). `invalid`, réservé aux adresses fictives
 *                     (RFC 2606), est toujours exclu.
 * - SMTP_HOST       : obligatoire en mode smtp.
 * - SMTP_PORT       : 1 à 65535 (défaut 587).
 * - SMTP_SECURE     : true (TLS dès la connexion, port 465 en général) ou
 *                     false (STARTTLS), défaut false. STARTTLS est exigé dès que
 *                     SMTP_USER est défini, facultatif sinon.
 * - SMTP_USER, SMTP_PASSWORD : tous deux ou aucun (relais sans
 *                     authentification) ; obligatoires en production, où le
 *                     mot de passe ne peut pas garder une valeur CHANGE_ME….
 * - SMTP_FROM       : expéditeur, « adresse » ou « Nom <adresse> ».
 * - SMTP_TIMEOUT_MS : délai d'expiration appliqué à la connexion, à
 *                     l'accueil du serveur et à l'inactivité pendant l'envoi,
 *                     1000 à 120000 ms (défaut 15000).
 */

import { estAdresseEmailValide } from '../notifications-email/adresse-email';
import { lire, lireBooleen, lireEntier } from './lecture-env';

export const SMTP_TIMEOUT_MS_DEFAUT = 15_000;
export const SMTP_TIMEOUT_MS_MIN = 1_000;
export const SMTP_TIMEOUT_MS_MAX = 120_000;
export const SMTP_PORT_DEFAUT = 587;
export const EMAILS_CONCURRENCE_DEFAUT = 3;
export const EMAILS_CONCURRENCE_MAX = 20;
export const EMAILS_PAR_MINUTE_MAX = 10_000;

export type ModeEmail = 'smtp' | 'journal';

export interface ConfigSmtp {
  host: string;
  port: number;
  secure: boolean;
  /** Absent : relais SMTP sans authentification (développement). */
  auth?: { user: string; pass: string };
  from: string;
  delaiExpirationMs: number;
}

/** Réglages du consommateur, communs aux deux modes. */
export interface DebitEmail {
  concurrence: number;
  /** 0 : aucun plafond. */
  parMinute: number;
  /** Domaines auxquels rien n'est envoyé, en minuscules. */
  domainesExclus: string[];
}

export type ConfigEmail =
  | { actif: false }
  | ({ actif: true; mode: 'journal' } & DebitEmail)
  | ({ actif: true; mode: 'smtp'; smtp: ConfigSmtp } & DebitEmail);

export class ConfigEmailInvalideError extends Error {
  constructor(public readonly problemes: string[]) {
    super(
      `Configuration e-mail invalide : ${problemes.join(' ; ')}. ` +
        'Voir la section « E-mails (worker) » de .env.example.',
    );
    this.name = 'ConfigEmailInvalideError';
  }
}

/** Domaine réservé qui n'existera jamais (RFC 2606) : données fictives. */
const DOMAINE_TOUJOURS_EXCLU = 'invalid';
const MOTIF_DOMAINE = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;

function lireDomainesExclus(
  env: NodeJS.ProcessEnv,
  problemes: string[],
): string[] {
  const domaines = (lire(env, 'EMAILS_DOMAINES_EXCLUS') ?? '')
    .split(',')
    .map((domaine) => domaine.trim().toLowerCase())
    .filter((domaine) => domaine !== '');
  if (!domaines.every((domaine) => MOTIF_DOMAINE.test(domaine))) {
    problemes.push(
      'EMAILS_DOMAINES_EXCLUS doit être une liste de domaines séparés par des virgules',
    );
  }
  return [...new Set([DOMAINE_TOUJOURS_EXCLU, ...domaines])];
}

/** Forme « Nom affiché <adresse> ». */
const MOTIF_NOM_ADRESSE = /^[^<>\r\n]*<([^<>\r\n]+)>$/;

/**
 * Extrait l'adresse d'un expéditeur « adresse » ou « Nom <adresse> », ou
 * renvoie `undefined` si la valeur n'a aucune de ces deux formes.
 */
export function extraireAdresseExpediteur(from: string): string | undefined {
  if (/[\r\n]/.test(from)) return undefined;
  const avecNom = MOTIF_NOM_ADRESSE.exec(from);
  const adresse = (avecNom ? avecNom[1] : from).trim();
  return estAdresseEmailValide(adresse) ? adresse : undefined;
}

/**
 * Lit et contrôle la configuration e-mail. Lève `ConfigEmailInvalideError`
 * avec la liste complète des problèmes (et non le premier seulement).
 */
export function chargerConfigEmail(
  env: NodeJS.ProcessEnv = process.env,
): ConfigEmail {
  const problemes: string[] = [];
  const production = lire(env, 'NODE_ENV') === 'production';

  const actif = lireBooleen(env, 'EMAILS_ACTIFS', false, problemes);
  if (problemes.length > 0) throw new ConfigEmailInvalideError(problemes);
  if (!actif) return { actif: false };

  const concurrence = lireEntier(
    env,
    'EMAILS_CONCURRENCE',
    EMAILS_CONCURRENCE_DEFAUT,
    1,
    EMAILS_CONCURRENCE_MAX,
    problemes,
  );
  const parMinute = lireEntier(
    env,
    'EMAILS_PAR_MINUTE',
    0,
    0,
    EMAILS_PAR_MINUTE_MAX,
    problemes,
  );
  const domainesExclus = lireDomainesExclus(env, problemes);

  const mode = (lire(env, 'EMAILS_MODE') ?? 'smtp').toLowerCase();
  if (mode === 'journal') {
    if (production) {
      throw new ConfigEmailInvalideError([
        'EMAILS_MODE=journal est interdit avec NODE_ENV=production (aucun e-mail ne serait envoyé)',
      ]);
    }
    if (problemes.length > 0) throw new ConfigEmailInvalideError(problemes);
    return {
      actif: true,
      mode: 'journal',
      concurrence,
      parMinute,
      domainesExclus,
    };
  }
  if (mode !== 'smtp') {
    throw new ConfigEmailInvalideError([
      'EMAILS_MODE doit valoir smtp ou journal',
    ]);
  }

  const host = lire(env, 'SMTP_HOST');
  if (!host) problemes.push('SMTP_HOST est obligatoire');

  const port = lireEntier(
    env,
    'SMTP_PORT',
    SMTP_PORT_DEFAUT,
    1,
    65_535,
    problemes,
  );
  const secure = lireBooleen(env, 'SMTP_SECURE', false, problemes);
  const delaiExpirationMs = lireEntier(
    env,
    'SMTP_TIMEOUT_MS',
    SMTP_TIMEOUT_MS_DEFAUT,
    SMTP_TIMEOUT_MS_MIN,
    SMTP_TIMEOUT_MS_MAX,
    problemes,
  );

  const user = lire(env, 'SMTP_USER');
  // Le mot de passe n'est pas « trimé » : un espace peut en faire partie.
  const pass = env.SMTP_PASSWORD ? env.SMTP_PASSWORD : undefined;
  if ((user === undefined) !== (pass === undefined)) {
    problemes.push(
      'SMTP_USER et SMTP_PASSWORD doivent être définis ensemble ou pas du tout',
    );
  } else if (production && user === undefined) {
    problemes.push(
      'SMTP_USER et SMTP_PASSWORD sont obligatoires avec NODE_ENV=production',
    );
  }
  if (production && pass !== undefined && /^change_me/i.test(pass.trim())) {
    problemes.push("SMTP_PASSWORD garde sa valeur d'exemple (CHANGE_ME…)");
  }

  const from = lire(env, 'SMTP_FROM');
  if (!from) {
    problemes.push('SMTP_FROM est obligatoire');
  } else if (extraireAdresseExpediteur(from) === undefined) {
    problemes.push(
      'SMTP_FROM doit avoir la forme « adresse » ou « Nom <adresse> »',
    );
  }

  if (problemes.length > 0) throw new ConfigEmailInvalideError(problemes);

  return {
    actif: true,
    mode: 'smtp',
    concurrence,
    parMinute,
    domainesExclus,
    smtp: {
      host: host as string,
      port,
      secure,
      ...(user !== undefined && pass !== undefined
        ? { auth: { user, pass } }
        : {}),
      from: from as string,
      delaiExpirationMs,
    },
  };
}
