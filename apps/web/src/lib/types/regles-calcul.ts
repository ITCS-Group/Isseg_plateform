/** Miroirs de apps/api/src/pedagogie/resultats-annuels/dto/parametres-calcul.dto.ts. */

export type ModeArrondi = "DEMI_SUPERIEUR" | "DEMI_PAIR" | "TRONCATURE";
export type RegleRattrapage = "REMPLACE_MOYENNE_COURS" | "REMPLACE_EXAMEN" | "MEILLEURE_MOYENNE";
export type NoteManquante = "COURS_INCOMPLET" | "NOTE_ZERO";

export interface ReglesCalculBody {
  poidsCC: number;
  poidsTP: number;
  poidsExamen: number;
  decimalesArrondi: number;
  modeArrondi: ModeArrondi;
  seuilValidationCours: number;
  regleRattrapage: RegleRattrapage;
  noteManquante: NoteManquante;
  mentions: { libelle: string; seuil: number }[];
  /** Version lue, exigée pour remplacer des règles existantes. */
  version?: number;
}

export interface ReglesCalcul extends ReglesCalculBody {
  id: string;
  filiereId: string;
  anneeId: string;
  anneeLibelle: string;
  version: number;
  updatedAt: string;
}

/** `null` : maquette non saisie. */
export interface MaquetteCours {
  coursClasseId: string;
  codeCours: string;
  titre: string;
  coefficient: number | null;
  credits: number | null;
}
