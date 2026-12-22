/**
 * Événements d'outbox de la synchronisation Moodle (chantier B-10b).
 *
 * Chaque type correspond à une route de `services/moodle-service` et son
 * `payload` est **exactement** le corps JSON de cette route : le microservice
 * valide en liste blanche et refuse tout champ non déclaré (HTTP 400). Le
 * worker (B-10c) transmet donc le payload tel quel, sans le transformer.
 *
 * | eventType                    | Route du microservice      | aggregateId    |
 * |------------------------------|----------------------------|----------------|
 * | MOODLE_UTILISATEUR_SYNC      | POST /sync/utilisateurs    | Utilisateur.id |
 * | MOODLE_CATEGORIE_SYNC        | POST /sync/categories      | Filiere.id     |
 * | MOODLE_COURS_SYNC            | POST /sync/cours           | CoursClasse.id |
 * | MOODLE_INSCRIPTION_SYNC      | POST /sync/inscriptions    | CoursClasse.id |
 * | MOODLE_DESINSCRIPTION_SYNC   | POST /sync/desinscriptions | CoursClasse.id |
 *
 * Correspondance ISSEG ↔ Moodle : le champ `idnumber` de Moodle porte l'UUID
 * ISSEG (compte, filière, cours-classe). Aucune table de correspondance.
 */

export const MOODLE_UTILISATEUR_SYNC = 'MOODLE_UTILISATEUR_SYNC';
export const MOODLE_CATEGORIE_SYNC = 'MOODLE_CATEGORIE_SYNC';
export const MOODLE_COURS_SYNC = 'MOODLE_COURS_SYNC';
export const MOODLE_INSCRIPTION_SYNC = 'MOODLE_INSCRIPTION_SYNC';
export const MOODLE_DESINSCRIPTION_SYNC = 'MOODLE_DESINSCRIPTION_SYNC';

/** Rôles ISSEG dont les comptes sont synchronisés vers Moodle. */
export const ROLES_COMPTE_MOODLE: readonly string[] = ['ETUDIANT', 'ENSEIGNANT'];

/** Rôle d'une inscription à un cours Moodle (contrat du microservice). */
export type RoleInscriptionMoodle = 'ETUDIANT' | 'ENSEIGNANT';

// ── Payloads (corps des routes du microservice) ──────────────────────────────

/** `POST /sync/utilisateurs`. */
export interface PayloadUtilisateurMoodle {
  idnumber: string;
  email: string;
  prenom: string;
  nom: string;
}

/** `POST /sync/categories` (une catégorie par filière). */
export interface PayloadCategorieMoodle {
  idnumber: string;
  nom: string;
}

/** `POST /sync/cours` (un cours Moodle par cours-classe). */
export interface PayloadCoursMoodle {
  idnumber: string;
  shortname: string;
  fullname: string;
  categorieIdnumber: string;
  resume?: string;
}

/** `POST /sync/inscriptions`. */
export interface PayloadInscriptionMoodle {
  coursIdnumber: string;
  utilisateurIdnumber: string;
  role: RoleInscriptionMoodle;
}

/** `POST /sync/desinscriptions`. */
export interface PayloadDesinscriptionMoodle {
  coursIdnumber: string;
  utilisateurIdnumber: string;
}

export type EvenementMoodle =
  | { eventType: typeof MOODLE_UTILISATEUR_SYNC; aggregateId: string; payload: PayloadUtilisateurMoodle }
  | { eventType: typeof MOODLE_CATEGORIE_SYNC; aggregateId: string; payload: PayloadCategorieMoodle }
  | { eventType: typeof MOODLE_COURS_SYNC; aggregateId: string; payload: PayloadCoursMoodle }
  | { eventType: typeof MOODLE_INSCRIPTION_SYNC; aggregateId: string; payload: PayloadInscriptionMoodle }
  | {
      eventType: typeof MOODLE_DESINSCRIPTION_SYNC;
      aggregateId: string;
      payload: PayloadDesinscriptionMoodle;
    };

// ── Longueurs maximales imposées par le microservice (colonnes Moodle) ──────

const MAX_NOM_PERSONNE = 100;
const MAX_NOM_CATEGORIE = 255;
const MAX_FULLNAME = 254;
const MAX_RESUME = 10_000;

/** Tronque un libellé à la longueur acceptée par Moodle (jamais un identifiant). */
function tronquer(texte: string, max: number): string {
  const nettoye = texte.trim();
  return nettoye.length <= max ? nettoye : nettoye.slice(0, max).trimEnd();
}

// ── Construction des événements ──────────────────────────────────────────────

export interface CompteSource {
  id: string;
  email: string;
  nom: string;
  prenom: string;
}

/**
 * Compte Moodle d'un utilisateur. L'e-mail n'est jamais tronqué : un e-mail de
 * plus de 100 caractères est refusé par le microservice (400), à corriger dans
 * le compte ISSEG.
 */
export function evenementUtilisateur(compte: CompteSource): EvenementMoodle {
  return {
    eventType: MOODLE_UTILISATEUR_SYNC,
    aggregateId: compte.id,
    payload: {
      idnumber: compte.id,
      email: compte.email,
      prenom: tronquer(compte.prenom, MAX_NOM_PERSONNE),
      nom: tronquer(compte.nom, MAX_NOM_PERSONNE),
    },
  };
}

export function evenementCategorie(filiere: { id: string; nom: string }): EvenementMoodle {
  return {
    eventType: MOODLE_CATEGORIE_SYNC,
    aggregateId: filiere.id,
    payload: { idnumber: filiere.id, nom: tronquer(filiere.nom, MAX_NOM_CATEGORIE) },
  };
}

/** Séparateur du nom abrégé : absent des codes de classe (`[A-Z0-9_-]`). */
const SEPARATEUR_SHORTNAME = '/';

/**
 * Nom abrégé Moodle d'un cours-classe : `<code du cours>/<code de la classe>`
 * (ex. `SEDU-L3-S1-101/SEDU-L3-A`). Unique, car les deux codes sont uniques
 * dans la plateforme et le séparateur n'apparaît pas dans un code de classe.
 * Stable tant que ni le code du cours ni celui de la classe ne change.
 */
export function shortnameCoursClasse(codeCours: string, codeClasse: string): string {
  return `${codeCours}${SEPARATEUR_SHORTNAME}${codeClasse}`;
}

export interface CoursClasseSource {
  id: string;
  cours: { codeCours: string; titre: string; description: string };
  classe: { codeClasse: string; libelle: string; filiereId: string };
}

export function evenementCours(coursClasse: CoursClasseSource): EvenementMoodle {
  const { cours, classe } = coursClasse;
  const resume = tronquer(cours.description, MAX_RESUME);
  return {
    eventType: MOODLE_COURS_SYNC,
    aggregateId: coursClasse.id,
    payload: {
      idnumber: coursClasse.id,
      shortname: shortnameCoursClasse(cours.codeCours, classe.codeClasse),
      fullname: tronquer(`${cours.titre} — ${classe.libelle}`, MAX_FULLNAME),
      categorieIdnumber: classe.filiereId,
      ...(resume !== '' ? { resume } : {}),
    },
  };
}

export function evenementInscription(
  coursClasseId: string,
  utilisateurId: string,
  role: RoleInscriptionMoodle,
): EvenementMoodle {
  return {
    eventType: MOODLE_INSCRIPTION_SYNC,
    aggregateId: coursClasseId,
    payload: { coursIdnumber: coursClasseId, utilisateurIdnumber: utilisateurId, role },
  };
}

export function evenementDesinscription(
  coursClasseId: string,
  utilisateurId: string,
): EvenementMoodle {
  return {
    eventType: MOODLE_DESINSCRIPTION_SYNC,
    aggregateId: coursClasseId,
    payload: { coursIdnumber: coursClasseId, utilisateurIdnumber: utilisateurId },
  };
}
