import { DecisionCircuitNotes, EtapeCircuitNotes, SessionNotes, TypeEpreuve } from '@prisma/client';

/**
 * Ordre des étapes du circuit de validation des notes (N-01).
 *
 * Fonctions pures, sans accès à la base ni route exposée : elles décrivent le
 * circuit pour que les transitions (N-03) et le verrouillage des notes (N-02)
 * s'appuient sur une seule source.
 *
 * Source : diagnostic institutionnel, repris dans REGLES_IMPLEMENTATION § 6.1
 * (aucun niveau ne peut être sauté ni fusionné sans décision écrite de
 * l'ISSEG). La liste définitive des étapes et les rôles habilités à chacune
 * restent À CONFIRMER (décision D-02) : aucun rôle n'est associé à une étape
 * ici, à dessein.
 */
export const ORDRE_ETAPES_CIRCUIT_NOTES: readonly EtapeCircuitNotes[] = Object.freeze([
  EtapeCircuitNotes.SAISIE_ENSEIGNANT,
  EtapeCircuitNotes.SECTION,
  EtapeCircuitNotes.COMITE_PROGRAMME,
  EtapeCircuitNotes.CONSEIL_DEPARTEMENT,
  EtapeCircuitNotes.COMMISSION_PEDAGOGIQUE,
  EtapeCircuitNotes.GRAND_CONSEIL,
  EtapeCircuitNotes.PUBLIE,
]);

/** Étape d'un lot à sa création. */
export const ETAPE_INITIALE_CIRCUIT_NOTES = EtapeCircuitNotes.SAISIE_ENSEIGNANT;

/** État final : les notes sont publiées, aucune décision n'est plus attendue. */
export const ETAPE_FINALE_CIRCUIT_NOTES = EtapeCircuitNotes.PUBLIE;

function rangEtape(etape: EtapeCircuitNotes): number {
  const rang = ORDRE_ETAPES_CIRCUIT_NOTES.indexOf(etape);
  if (rang === -1) {
    // Garde-fou : une valeur d'enum ajoutée au schéma sans être placée dans
    // l'ordre ci-dessus doit échouer bruyamment, jamais être sautée.
    throw new Error(`Étape du circuit des notes inconnue : ${String(etape)}`);
  }
  return rang;
}

/**
 * Étape qui suit `etape` en cas d'approbation, ou `null` si `etape` est l'état
 * final (PUBLIE).
 */
export function etapeSuivante(etape: EtapeCircuitNotes): EtapeCircuitNotes | null {
  return ORDRE_ETAPES_CIRCUIT_NOTES[rangEtape(etape) + 1] ?? null;
}

/**
 * Étape qui précède `etape`, ou `null` pour l'étape initiale (SAISIE_ENSEIGNANT).
 */
export function etapePrecedente(etape: EtapeCircuitNotes): EtapeCircuitNotes | null {
  const rang = rangEtape(etape);
  return rang === 0 ? null : ORDRE_ETAPES_CIRCUIT_NOTES[rang - 1];
}

/** Vrai si aucune décision n'est plus attendue sur un lot à cette étape. */
export function estEtapeFinale(etape: EtapeCircuitNotes): boolean {
  return etape === ETAPE_FINALE_CIRCUIT_NOTES;
}

/**
 * Vrai si la décision exige un motif non vide (REGLES_IMPLEMENTATION § 2
 * règle 4 : un rejet ou un renvoi est toujours motivé). Même règle que la
 * contrainte CHECK `DecisionLotNotes_motif_obligatoire_check`.
 */
export function motifObligatoire(decision: DecisionCircuitNotes): boolean {
  return decision !== DecisionCircuitNotes.APPROUVE;
}

/**
 * Session du lot dont relèvent les notes d'une épreuve de ce type : la clé
 * (cours-classe, année, session) d'un lot se déduit ainsi d'une note, sans
 * clé étrangère entre `NoteEtudiant` et `LotNotes`.
 */
export function sessionDuTypeEpreuve(type: TypeEpreuve): SessionNotes {
  return type === TypeEpreuve.RATTRAPAGE ? SessionNotes.RATTRAPAGE : SessionNotes.NORMALE;
}
