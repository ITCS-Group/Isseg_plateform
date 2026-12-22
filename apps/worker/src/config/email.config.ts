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
 * - SMTP_HOST       : obligatoire en mode smtp.
 * - SMTP_PORT       : 1 à 65535 (défaut 587).
 * - SMTP_SECURE     : true (TLS dès la connexion, port 465 en général) ou
 *                     false (STARTTLS si le serveur le propose), défaut false.
 * - SMTP_USER, SMTP_PASSWORD : tous deux ou aucun (relais sans
 *                     authentification) ; obligatoires en production, où le
 *                     mot de passe ne peut pas garder une valeur CHANGE_ME….
 * - SMTP_FROM       : expéditeur, « adresse » ou « Nom <adresse> ».
 * - SMTP_TIMEOUT_MS : délai d'expiration appliqué à la connexion, à
 *                     l'accueil du serveur et à l'inactivité pendant l'envoi,
 *                     1000 à 120000 ms (défaut 15000).
 */

import { estAdresseEmailValide } from '../notifications-email/adresse-email';

export const SMTP_TIMEOUT_MS_DEFAUT = 15_000;
export const SMTP_TIMEOUT_MS_MIN = 1_000;
export const SMTP_TIMEOUT_MS_MAX = 120_000;
export const SMTP_PORT_DEFAUT = 587;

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

export type ConfigEmail =
  | { actif: false }
  | { actif: true; mode: 'journal' }
  | { actif: true; mode: 'smtp'; smtp: ConfigSmtp };

export class ConfigEmailInvalideError extends Error {
  constructor(public readonly problemes: string[]) {
    super(
      `Configuration e-mail invalide : ${problemes.join(' ; ')}. ` +
        'Voir la section « E-mails (worker) » de .env.example.',
    );
    this.name = 'ConfigEmailInvalideError';
  }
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

function lire(env: NodeJS.ProcessEnv, nom: string): string | undefined {
  const valeur = env[nom]?.trim();
  return valeur ? valeur : undefined;
}

function lireBooleen(
  env: NodeJS.ProcessEnv,
  nom: string,
  defaut: boolean,
  problemes: string[],
): boolean {
  const valeur = lire(env, nom);
  if (valeur === undefined) return defaut;
  const normalisee = valeur.toLowerCase();
  if (normalisee === 'true') return true;
  if (normalisee === 'false') return false;
  problemes.push(`${nom} doit valoir true ou false`);
  return defaut;
}

function lireEntier(
  env: NodeJS.ProcessEnv,
  nom: string,
  defaut: number,
  min: number,
  max: number,
  problemes: string[],
): number {
  const valeur = lire(env, nom);
  if (valeur === undefined) return defaut;
  const nombre = /^\d+$/.test(valeur) ? Number(valeur) : Number.NaN;
  if (!Number.isSafeInteger(nombre) || nombre < min || nombre > max) {
    problemes.push(`${nom} doit être un entier entre ${min} et ${max}`);
    return defaut;
  }
  return nombre;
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

  const mode = (lire(env, 'EMAILS_MODE') ?? 'smtp').toLowerCase();
  if (mode === 'journal') {
    if (production) {
      throw new ConfigEmailInvalideError([
        'EMAILS_MODE=journal est interdit avec NODE_ENV=production (aucun e-mail ne serait envoyé)',
      ]);
    }
    return { actif: true, mode: 'journal' };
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
