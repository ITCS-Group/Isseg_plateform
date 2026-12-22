/**
 * Classement des erreurs d'envoi SMTP : faut-il réessayer ?
 *
 * Contrainte réseau (CLAUDE.md) : un envoi d'e-mail est une écriture non
 * critique, réessayée avec backoff quand l'échec peut se résorber seul
 * (coupure, délai dépassé, serveur momentanément indisponible), jamais quand
 * le même message serait refusé à nouveau.
 *
 * Règles, dans cet ordre :
 * 1. Une réponse SMTP fait foi (RFC 5321) : 5xx → définitive, sauf 503
 *    (mauvaise séquence de commandes, rejouable sur une nouvelle connexion) ;
 *    4xx, 503 et toute autre réponse inattendue → transitoire.
 * 2. Sans réponse SMTP, les codes nodemailer qui décrivent un message, une
 *    enveloppe ou une configuration refusés (`EENVELOPE`, `EMESSAGE`,
 *    `EAUTH`, `ENOAUTH`, `ECONFIG`, `EMAXRECIPIENTS`, `EREQUIRETLS`) →
 *    définitive : réessayer n'y changerait rien.
 * 3. Tout le reste (`ETIMEDOUT`, `ECONNECTION`, `ESOCKET`, `EDNS`, `ETLS`,
 *    `EPROTOCOL`, erreurs réseau de Node, erreur inconnue) → transitoire.
 *    Le nombre de tentatives reste borné à 3 : une erreur de configuration
 *    classée transitoire par prudence coûte au plus deux essais de plus.
 */

export type ClasseErreurSmtp = 'transitoire' | 'definitive';

export interface ErreurSmtpClassee {
  classe: ClasseErreurSmtp;
  /** Code d'erreur (nodemailer ou Node), seulement s'il a une forme sûre. */
  code?: string;
  /** Code de réponse SMTP numérique, s'il y en a un. */
  reponse?: number;
}

const CODES_DEFINITIFS = new Set([
  'EENVELOPE',
  'EMESSAGE',
  'EAUTH',
  'ENOAUTH',
  'ECONFIG',
  'EMAXRECIPIENTS',
  'EREQUIRETLS',
]);

/** Un code journalisable : lettres majuscules, chiffres et `_` uniquement. */
const MOTIF_CODE = /^[A-Z0-9_]{1,40}$/;

/**
 * Classe une erreur levée par `sendMail`. Ne lit jamais `message` ni
 * `response` (qui peuvent contenir des adresses de destinataires) : seuls le
 * code et le code de réponse numérique sont retenus.
 */
export function classerErreurSmtp(erreur: unknown): ErreurSmtpClassee {
  const champs = (
    typeof erreur === 'object' && erreur !== null ? erreur : {}
  ) as {
    code?: unknown;
    responseCode?: unknown;
  };
  const code =
    typeof champs.code === 'string' && MOTIF_CODE.test(champs.code)
      ? champs.code
      : undefined;
  const reponse =
    typeof champs.responseCode === 'number' &&
    Number.isInteger(champs.responseCode) &&
    champs.responseCode >= 100 &&
    champs.responseCode <= 599
      ? champs.responseCode
      : undefined;

  let classe: ClasseErreurSmtp;
  if (reponse !== undefined) {
    classe = reponse >= 500 && reponse !== 503 ? 'definitive' : 'transitoire';
  } else if (code !== undefined && CODES_DEFINITIFS.has(code)) {
    classe = 'definitive';
  } else {
    classe = 'transitoire';
  }

  return {
    classe,
    ...(code !== undefined ? { code } : {}),
    ...(reponse !== undefined ? { reponse } : {}),
  };
}

/** Description courte et sans donnée personnelle, pour les journaux. */
export function decrireErreurSmtp(erreur: ErreurSmtpClassee): string {
  return `code=${erreur.code ?? 'inconnu'} reponse=${erreur.reponse ?? 'aucune'}`;
}
