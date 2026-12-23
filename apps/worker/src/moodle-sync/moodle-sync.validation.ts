import {
  ROUTES_MOODLE_SYNC,
  TypeEvenementMoodle,
  estTypeEvenementMoodle,
} from './moodle-sync.constants';

export interface DonneesJobMoodleSync {
  eventId: string;
  eventType: TypeEvenementMoodle;
  aggregateId: string;
  /** Corps JSON de la route, transmis tel quel au microservice. */
  payload: Record<string, unknown>;
}

/**
 * Données de job non conformes au contrat. Les problèmes ne citent que des
 * noms de champ, jamais une valeur : le message est conservé par BullMQ
 * (`failedReason`) et journalisé.
 */
export class DonneesJobMoodleInvalidesError extends Error {
  constructor(public readonly problemes: string[]) {
    super(`Données du job moodle-sync invalides : ${problemes.join(' ; ')}`);
    this.name = 'DonneesJobMoodleInvalidesError';
  }
}

/** Forme d'un identifiant journalisable (un UUID convient). */
export const MOTIF_IDENTIFIANT = /^[A-Za-z0-9_.:-]{1,200}$/;

function estObjet(valeur: unknown): valeur is Record<string, unknown> {
  return (
    typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)
  );
}

/**
 * Contrôle l'enveloppe d'un job `moodle-sync` : identifiants, type connu et
 * payload objet. Le contenu du payload n'est pas contrôlé champ par champ :
 * le microservice le valide en liste blanche (HTTP 400 sinon), ce qui évite
 * de dupliquer son contrat ici. `createdAt` n'est pas utilisé.
 */
export function validerDonneesJobMoodleSync(
  donnees: unknown,
): DonneesJobMoodleSync {
  if (!estObjet(donnees)) {
    throw new DonneesJobMoodleInvalidesError(['données : objet attendu']);
  }
  const problemes: string[] = [];

  if (
    typeof donnees.eventId !== 'string' ||
    !MOTIF_IDENTIFIANT.test(donnees.eventId)
  ) {
    problemes.push(
      'eventId : identifiant attendu (lettres, chiffres et _ . : -, 200 caractères au plus)',
    );
  }
  if (!estTypeEvenementMoodle(donnees.eventType)) {
    problemes.push(
      `eventType : type inconnu (attendu : ${Object.keys(ROUTES_MOODLE_SYNC).join(', ')})`,
    );
  }
  if (
    typeof donnees.aggregateId !== 'string' ||
    donnees.aggregateId.trim() === ''
  ) {
    problemes.push('aggregateId : chaîne non vide attendue');
  }
  if (!estObjet(donnees.payload)) {
    problemes.push('payload : objet attendu');
  }

  if (problemes.length > 0) throw new DonneesJobMoodleInvalidesError(problemes);

  return {
    eventId: donnees.eventId as string,
    eventType: donnees.eventType as TypeEvenementMoodle,
    aggregateId: donnees.aggregateId as string,
    payload: donnees.payload as Record<string, unknown>,
  };
}
