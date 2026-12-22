import { estAdresseEmailValide } from './adresse-email';
import { LIMITES_PAYLOAD_EMAIL as L } from './notifications-email.constants';

export interface PayloadEmail {
  destinataires: string[];
  sujet: string;
  texte: string;
  html?: string;
}

export interface DonneesJobEmail {
  eventId: string;
  eventType: string;
  aggregateId: string;
  payload: PayloadEmail;
}

/**
 * Données de job non conformes au contrat. Les problèmes ne citent que des
 * chemins de champ (ex. `payload.destinataires[2]`), jamais une valeur : le
 * message est conservé par BullMQ (`failedReason`) et journalisé.
 */
export class DonneesJobInvalidesError extends Error {
  constructor(public readonly problemes: string[]) {
    super(`Données du job invalides : ${problemes.join(' ; ')}`);
    this.name = 'DonneesJobInvalidesError';
  }
}

/**
 * L'id de l'événement entre dans le Message-ID et dans les journaux : forme
 * restreinte (un UUID convient), sans espace ni retour à la ligne.
 */
const MOTIF_EVENT_ID = /^[A-Za-z0-9_.:-]{1,200}$/;

function estObjet(valeur: unknown): valeur is Record<string, unknown> {
  return (
    typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)
  );
}

function verifierIdentifiant(
  valeur: unknown,
  champ: string,
  problemes: string[],
): void {
  if (typeof valeur !== 'string' || valeur.trim() === '') {
    problemes.push(`${champ} : chaîne non vide attendue`);
  } else if (valeur.length > L.identifiantMax) {
    problemes.push(`${champ} : ${L.identifiantMax} caractères au plus`);
  }
}

/**
 * Contrôle les données d'un job `notifications-email` et les renvoie typées.
 * Lève `DonneesJobInvalidesError` avec la liste de tous les problèmes.
 */
export function validerDonneesJobEmail(donnees: unknown): DonneesJobEmail {
  const problemes: string[] = [];

  if (!estObjet(donnees)) {
    throw new DonneesJobInvalidesError(['données : objet attendu']);
  }

  verifierIdentifiant(donnees.eventId, 'eventId', problemes);
  if (
    typeof donnees.eventId === 'string' &&
    donnees.eventId.trim() !== '' &&
    !MOTIF_EVENT_ID.test(donnees.eventId)
  ) {
    problemes.push('eventId : lettres, chiffres et _ . : - uniquement');
  }
  verifierIdentifiant(donnees.eventType, 'eventType', problemes);
  verifierIdentifiant(donnees.aggregateId, 'aggregateId', problemes);

  const payload = donnees.payload;
  if (!estObjet(payload)) {
    problemes.push('payload : objet attendu');
    throw new DonneesJobInvalidesError(problemes);
  }

  const { destinataires, sujet, texte, html } = payload;

  if (!Array.isArray(destinataires)) {
    problemes.push('payload.destinataires : tableau attendu');
  } else if (
    destinataires.length < L.destinatairesMin ||
    destinataires.length > L.destinatairesMax
  ) {
    problemes.push(
      `payload.destinataires : ${L.destinatairesMin} à ${L.destinatairesMax} adresses attendues`,
    );
  } else {
    destinataires.forEach((adresse, index) => {
      if (!estAdresseEmailValide(adresse)) {
        problemes.push(`payload.destinataires[${index}] : adresse invalide`);
      }
    });
  }

  if (typeof sujet !== 'string' || sujet.trim() === '') {
    problemes.push('payload.sujet : chaîne non vide attendue');
  } else if (/[\r\n]/.test(sujet)) {
    problemes.push('payload.sujet : retour à la ligne interdit');
  } else if (sujet.length > L.sujetMax) {
    problemes.push(`payload.sujet : ${L.sujetMax} caractères au plus`);
  }

  if (typeof texte !== 'string' || texte.trim() === '') {
    problemes.push('payload.texte : chaîne non vide attendue');
  } else if (texte.length > L.texteMax) {
    problemes.push(`payload.texte : ${L.texteMax} caractères au plus`);
  }

  // `html` absent ou null : message texte seul.
  if (html !== undefined && html !== null) {
    if (typeof html !== 'string' || html.trim() === '') {
      problemes.push('payload.html : chaîne non vide attendue si présent');
    } else if (html.length > L.htmlMax) {
      problemes.push(`payload.html : ${L.htmlMax} caractères au plus`);
    }
  }

  if (problemes.length > 0) throw new DonneesJobInvalidesError(problemes);

  return {
    eventId: donnees.eventId as string,
    eventType: donnees.eventType as string,
    aggregateId: donnees.aggregateId as string,
    payload: {
      destinataires: [...(destinataires as string[])],
      sujet: sujet as string,
      texte: texte as string,
      ...(typeof html === 'string' ? { html } : {}),
    },
  };
}
