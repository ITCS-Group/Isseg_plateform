import type { TypeLocal } from "@/lib/types/locaux";

export const API_LOCAUX = "/locaux";

/** Miroirs de CreateLocalDto. */
export const CODE_LOCAL_PATTERN = "[A-Z0-9][A-Z0-9_.\\-]*";
export const CAPACITE_MAX = 10_000;

export const TYPE_LOCAL_LABELS: Record<TypeLocal, string> = {
  SALLE_COURS: "Salle de cours",
  AMPHITHEATRE: "Amphithéâtre",
  LABORATOIRE: "Laboratoire",
  BUREAU: "Bureau",
  SALLE_INFORMATIQUE: "Salle informatique",
  BIBLIOTHEQUE: "Bibliothèque",
  SANITAIRE: "Sanitaires",
  AUTRE: "Autre",
};
export const TYPES_LOCAL = Object.keys(TYPE_LOCAL_LABELS) as TypeLocal[];
