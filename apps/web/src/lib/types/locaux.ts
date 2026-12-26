// Miroirs de apps/api/src/locaux/dto

export type TypeLocal =
  | "SALLE_COURS"
  | "AMPHITHEATRE"
  | "LABORATOIRE"
  | "BUREAU"
  | "SALLE_INFORMATIQUE"
  | "BIBLIOTHEQUE"
  | "SANITAIRE"
  | "AUTRE";

export interface ContenuLocal {
  code: string;
  batiment: string;
  libelle: string;
  type: TypeLocal;
  /** `null` : sans objet ou inconnue. */
  capacite: number | null;
  /** En travaux, donc temporairement indisponible. */
  enChantier: boolean;
}

export interface Local extends ContenuLocal {
  id: string;
  /** Un local ne se supprime pas : il se désactive. */
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}
