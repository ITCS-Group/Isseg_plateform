/**
 * Signalements d'état civil et de bourse (chantier S-09).
 *
 * Sources : analyse des entretiens (§ 4.2, domaines absents du plan) —
 * « signalement des problèmes de bourse (déclaratif) ; incidents d'état
 * civil, renvoyés au service des examens » ; plan backend (S-09). Rien de
 * plus n'est sourcé : rôles, champs, destinataires et plafond ci-dessous
 * sont des HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le
 * code :
 * - `SIGNALEMENT_ROLES_INSTRUCTION` : rôles qui ouvrent un signalement pour un
 *   étudiant, le transmettent et le clôturent (défaut : SCOLARITE) ;
 * - `SIGNALEMENT_ROLES_LECTURE` : rôles qui consultent tous les signalements
 *   (défaut : ADMIN, SCOLARITE) ; l'étudiant consulte les siens ;
 * - `SIGNALEMENT_ETAT_CIVIL_CHAMPS` : codes des champs d'état civil
 *   signalables (défaut : NOM, PRENOM, DATE_NAISSANCE, LIEU_NAISSANCE, SEXE,
 *   NATIONALITE) ;
 * - `SIGNALEMENT_ETAT_CIVIL_DESTINATAIRE` : destinataire proposé par défaut à
 *   la transmission d'un signalement d'état civil (défaut : « Service des
 *   examens ») — texte libre, le service n'a pas de rôle dans la plateforme ;
 * - `SIGNALEMENT_BOURSE_DESTINATAIRE` : idem pour une bourse (aucun défaut :
 *   le destinataire est alors saisi à la transmission) ;
 * - `SIGNALEMENT_MAX_OUVERTS_ETUDIANT` : nombre de signalements non clos
 *   qu'un étudiant peut avoir déposés lui-même (défaut 5, de 1 à 50).
 *
 * Même organisation que les autres configurations : `lireConfigSignalements`
 * (`config/configuration.ts`), `listerAnomaliesConfigSignalements`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigSignalements {
  rolesInstruction: string[];
  rolesLecture: string[];
  champsEtatCivil: string[];
  destinataireEtatCivil: string | null;
  destinataireBourse: string | null;
  maxOuvertsEtudiant: number;
}

export const CONFIG_SIGNALEMENTS = Symbol('CONFIG_SIGNALEMENTS');

const VARIABLES = {
  rolesInstruction: 'SIGNALEMENT_ROLES_INSTRUCTION',
  rolesLecture: 'SIGNALEMENT_ROLES_LECTURE',
  champsEtatCivil: 'SIGNALEMENT_ETAT_CIVIL_CHAMPS',
  destinataireEtatCivil: 'SIGNALEMENT_ETAT_CIVIL_DESTINATAIRE',
  destinataireBourse: 'SIGNALEMENT_BOURSE_DESTINATAIRE',
  maxOuvertsEtudiant: 'SIGNALEMENT_MAX_OUVERTS_ETUDIANT',
} as const satisfies Record<keyof ConfigSignalements, string>;

type ChampListe = 'rolesInstruction' | 'rolesLecture' | 'champsEtatCivil';
type ChampDestinataire = 'destinataireEtatCivil' | 'destinataireBourse';

export const DEFAUTS_SIGNALEMENTS: Readonly<Record<ChampListe, readonly string[]>> &
  Readonly<Record<ChampDestinataire, string | null>> & { maxOuvertsEtudiant: number } = Object.freeze({
  rolesInstruction: Object.freeze(['SCOLARITE']),
  rolesLecture: Object.freeze(['ADMIN', 'SCOLARITE']),
  champsEtatCivil: Object.freeze([
    'NOM',
    'PRENOM',
    'DATE_NAISSANCE',
    'LIEU_NAISSANCE',
    'SEXE',
    'NATIONALITE',
  ]),
  destinataireEtatCivil: 'Service des examens',
  destinataireBourse: null,
  maxOuvertsEtudiant: 5,
});

/** Bornes admises pour le plafond de signalements non clos d'un étudiant. */
export const MAX_OUVERTS_BORNES = { min: 1, max: 50 } as const;
/** Longueur maximale d'un destinataire (même borne que le corps de transmission). */
export const DESTINATAIRE_LONGUEUR_MAX = 200;

const FORME_CODE = /^[A-Z][A-Z0-9_]*$/;

function lire(env: Record<string, unknown>, cle: string): string | null {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : null;
}

function decouper(valeur: string): string[] {
  return [
    ...new Set(
      valeur
        .split(',')
        .map((code) => code.trim())
        .filter(Boolean),
    ),
  ];
}

function entier(valeur: string): number | null {
  return /^\d+$/.test(valeur) ? Number(valeur) : null;
}

function destinataireValide(valeur: string): boolean {
  return valeur.length > 0 && valeur.length <= DESTINATAIRE_LONGUEUR_MAX;
}

export function lireConfigSignalements(env: Record<string, unknown>): ConfigSignalements {
  const liste = (champ: ChampListe): string[] => {
    const valeur = lire(env, VARIABLES[champ]);
    const codes = valeur !== null ? decouper(valeur) : [];
    return codes.length > 0 ? codes : [...DEFAUTS_SIGNALEMENTS[champ]];
  };
  const destinataire = (champ: ChampDestinataire): string | null => {
    const valeur = lire(env, VARIABLES[champ]);
    return valeur !== null && destinataireValide(valeur) ? valeur : DEFAUTS_SIGNALEMENTS[champ];
  };
  const max = entier(lire(env, VARIABLES.maxOuvertsEtudiant) ?? '');
  return {
    rolesInstruction: liste('rolesInstruction'),
    rolesLecture: liste('rolesLecture'),
    champsEtatCivil: liste('champsEtatCivil'),
    destinataireEtatCivil: destinataire('destinataireEtatCivil'),
    destinataireBourse: destinataire('destinataireBourse'),
    maxOuvertsEtudiant:
      max !== null && max >= MAX_OUVERTS_BORNES.min && max <= MAX_OUVERTS_BORNES.max
        ? max
        : DEFAUTS_SIGNALEMENTS.maxOuvertsEtudiant,
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigSignalements(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const champ of ['rolesInstruction', 'rolesLecture', 'champsEtatCivil'] as const) {
    const variable = VARIABLES[champ];
    const valeur = lire(env, variable);
    if (valeur === null) continue;
    const codes = decouper(valeur);
    if (codes.length === 0) {
      anomalies.push(`${variable} : au moins une valeur attendue (liste séparée par des virgules)`);
    } else if (codes.some((code) => !FORME_CODE.test(code))) {
      anomalies.push(`${variable} : code invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  for (const champ of ['destinataireEtatCivil', 'destinataireBourse'] as const) {
    const variable = VARIABLES[champ];
    const valeur = lire(env, variable);
    if (valeur !== null && !destinataireValide(valeur)) {
      anomalies.push(`${variable} : texte de 1 à ${DESTINATAIRE_LONGUEUR_MAX} caractères attendu`);
    }
  }
  const max = lire(env, VARIABLES.maxOuvertsEtudiant);
  if (max !== null) {
    const n = entier(max);
    if (n === null || n < MAX_OUVERTS_BORNES.min || n > MAX_OUVERTS_BORNES.max) {
      anomalies.push(
        `${VARIABLES.maxOuvertsEtudiant} : entier attendu entre ${MAX_OUVERTS_BORNES.min} et ${MAX_OUVERTS_BORNES.max}`,
      );
    }
  }
  return anomalies;
}
