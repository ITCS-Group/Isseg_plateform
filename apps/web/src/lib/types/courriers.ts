// Miroirs partiels de apps/api/src/courrier/dto/courrier.dto.ts

export type RegistreCourrier = "ARRIVEE" | "DEPART" | "ACTE";
export type StatutCourrier = "ENREGISTRE" | "ANNULE";

/** Champs corrigeables ; `null` : valeur facultative absente. */
export interface ContenuCourrier {
  /** Code parmi COURRIER_RUBRIQUES (configuration de l'API). */
  rubrique: string;
  objet: string;
  /** Expéditeur à l'arrivée, destinataire au départ, absent pour un acte. */
  correspondant: string | null;
  /** Numéro porté par le courrier reçu : arrivée seulement. */
  numeroOrigine: string | null;
  /** Date seule, AAAA-MM-JJ. */
  dateCourrier: string | null;
  observations: string | null;
}

export interface Courrier extends ContenuCourrier {
  id: string;
  registre: RegistreCourrier;
  numero: string;
  statut: StatutCourrier;
  motifAnnulation: string | null;
  annuleLe: string | null;
  enregistreParId: string;
  version: number;
  createdAt: string;
}

export interface PieceCourrier {
  fichierId: string;
  nomOriginal: string;
  taille: number;
  ajouteLe: string;
}

export interface CorrectionCourrier {
  id: string;
  motif: string;
  /** Champs modifiés seulement. */
  avant: Partial<ContenuCourrier>;
  apres: Partial<ContenuCourrier>;
  createdAt: string;
}

export interface CourrierDetail extends Courrier {
  pieces: PieceCourrier[];
  corrections: CorrectionCourrier[];
}
