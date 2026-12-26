import type { PieceReferentiel } from "@/lib/types/inscriptions";

export const PAGE_PIECES_REQUISES = "/scolarite/pieces-requises";
export const API_PIECES_REQUISES = "/pieces-requises";

/** Miroirs des limites de CreerPieceRequiseDto (API). */
export const LIBELLE_MAX = 200;
export const DESCRIPTION_MAX = 1000;
export const SOURCE_MAX = 200;
export const EXEMPLAIRES_MAX = 20;
export const ORDRE_MAX = 1000;

/** Ce qui se modifie encore après la création ; le type de dossier, le code et la filière sont figés. */
export type ContenuPiece = Pick<
  PieceReferentiel,
  "libelle" | "description" | "obligatoire" | "fichierExige" | "nombreExemplaires" | "ordre" | "source"
>;

export const contenuPiece = (p: PieceReferentiel): ContenuPiece => ({
  libelle: p.libelle,
  description: p.description,
  obligatoire: p.obligatoire,
  fichierExige: p.fichierExige,
  nombreExemplaires: p.nombreExemplaires,
  ordre: p.ordre,
  source: p.source,
});
