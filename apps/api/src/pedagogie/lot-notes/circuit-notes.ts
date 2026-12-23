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
  EtapeCircuitNotes.PRESENTATION_ETUDIANTS,
  EtapeCircuitNotes.SECTION,
  EtapeCircuitNotes.COMITE_PROGRAMME,
  EtapeCircuitNotes.CONSEIL_DEPARTEMENT,
  EtapeCircuitNotes.COMMISSION_PEDAGOGIQUE,
  EtapeCircuitNotes.GRAND_CONSEIL,
  EtapeCircuitNotes.PUBLIE,
]);

/** Étape d'un lot à sa création. */
export const ETAPE_INITIALE_CIRCUIT_NOTES = EtapeCircuitNotes.SAISIE_ENSEIGNANT;

/**
 * Étapes où décide le titulaire du cours, et lui seul parmi les enseignants :
 * la saisie (soumission) et la présentation aux étudiants (transmission à la
 * section, N-02b). Au-delà, la séparation des rôles l'écarte de ses propres
 * notes (REGLES_IMPLEMENTATION § 2 règle 2).
 */
export const ETAPES_DU_TITULAIRE: readonly EtapeCircuitNotes[] = Object.freeze([
  EtapeCircuitNotes.SAISIE_ENSEIGNANT,
  EtapeCircuitNotes.PRESENTATION_ETUDIANTS,
]);

export function estEtapeDuTitulaire(etape: EtapeCircuitNotes): boolean {
  return ETAPES_DU_TITULAIRE.includes(etape);
}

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

/** Libellés des étapes, pour les messages et les notifications. */
export const LIBELLES_ETAPES_CIRCUIT_NOTES: Readonly<Record<EtapeCircuitNotes, string>> =
  Object.freeze({
    SAISIE_ENSEIGNANT: 'saisie enseignant',
    PRESENTATION_ETUDIANTS: 'présentation aux étudiants',
    SECTION: 'section',
    COMITE_PROGRAMME: 'comité de programme',
    CONSEIL_DEPARTEMENT: 'conseil de département',
    COMMISSION_PEDAGOGIQUE: 'commission pédagogique',
    GRAND_CONSEIL: 'Grand Conseil',
    PUBLIE: 'publié',
  });

/**
 * Résultat d'une décision prise à une étape (N-03) : l'étape résultante, ou le
 * motif pour lequel la décision n'est pas recevable à cette étape.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION (décision D-02) :
 * - APPROUVE fait passer à l'étape suivante. À la saisie enseignant, c'est la
 *   soumission du lot, qui ouvre la présentation aux étudiants (N-02b) ; à la
 *   présentation, c'est la transmission à la section, sous les conditions de
 *   `PresentationNotesService` ; au Grand Conseil, c'est la publication (N-04 :
 *   mise à disposition des étudiants, preuve de communication, dépôt) ;
 * - REJETE renvoie le lot à la saisie enseignant (les notes redeviennent
 *   modifiables, N-02) ;
 * - RENVOYE renvoie le lot à l'étape précédente (de la section, à la
 *   présentation déjà close ; de la présentation, à la saisie) ;
 * - à la saisie enseignant, ni rejet ni renvoi : le lot n'a pas encore été
 *   soumis. Aucune décision sur un lot publié (correction formelle, N-06).
 */
export type ResultatDecision =
  | { recevable: true; etapeResultante: EtapeCircuitNotes }
  | { recevable: false; raison: string };

export function etapeApresDecision(
  etape: EtapeCircuitNotes,
  decision: DecisionCircuitNotes,
): ResultatDecision {
  if (estEtapeFinale(etape)) {
    return {
      recevable: false,
      raison: 'Le lot est publié : une modification passe par une correction formelle.',
    };
  }

  switch (decision) {
    case DecisionCircuitNotes.APPROUVE:
      // Non nul : l'étape n'est pas finale.
      return { recevable: true, etapeResultante: etapeSuivante(etape) as EtapeCircuitNotes };
    case DecisionCircuitNotes.REJETE:
    case DecisionCircuitNotes.RENVOYE: {
      if (etape === ETAPE_INITIALE_CIRCUIT_NOTES) {
        return {
          recevable: false,
          raison: 'Un lot en saisie enseignant n’a pas été soumis : il ne peut être ni rejeté ni renvoyé.',
        };
      }
      return {
        recevable: true,
        etapeResultante:
          decision === DecisionCircuitNotes.REJETE
            ? ETAPE_INITIALE_CIRCUIT_NOTES
            : (etapePrecedente(etape) as EtapeCircuitNotes),
      };
    }
  }
}
