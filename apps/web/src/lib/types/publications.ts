// Miroirs partiels de apps/api/src/editions/dto/editions.dto.ts

export type TypePublication = "OUVRAGE" | "NUMERO_REVUE" | "AUTRE";

export type StatutPublication =
  | "DEPOSEE"
  | "EN_LECTURE"
  | "A_REVISER"
  | "ACCEPTEE"
  | "PUBLIEE"
  | "REJETEE"
  | "RETIREE";

export type SensAvis = "FAVORABLE" | "A_REVISER" | "DEFAVORABLE";
export type TypePiecePublication = "MANUSCRIT" | "RAPPORT_LECTURE" | "VERSION_FINALE";

/** Champs saisis de la notice. Un champ facultatif absent est effacé à l'enregistrement. */
export interface NoticeSaisie {
  type: TypePublication;
  titre: string;
  auteurs: string[];
  resume?: string;
  revue?: string;
  numeroRevue?: string;
}

/** GET /publications/catalogue. Dates AAAA-MM-JJ, sauf `creeLe`, `saisiLe`, `ajouteeLe` et `isbnAttribueLe`. */
export interface NoticePublication {
  id: string;
  type: TypePublication;
  titre: string;
  auteurs: string[];
  revue: string | null;
  numeroRevue: string | null;
  isbn: string | null;
  datePublication: string | null;
  codeArchive: string | null;
}

export interface Publication extends NoticePublication {
  statut: StatutPublication;
  /** Tour de lecture : une révision demandée en ouvre un nouveau. */
  tour: number;
  version: number;
  creeLe: string;
}

export interface AvisLecture {
  tour: number;
  lecteur: string;
  sens: SensAvis;
  commentaire: string | null;
  saisiLe: string;
}

export interface PiecePublication {
  fichierId: string;
  type: TypePiecePublication;
  tour: number;
  nomOriginal: string;
  taille: number;
  ajouteeLe: string;
}

export interface PublicationDetail extends Publication {
  resume: string | null;
  dateDecision: string | null;
  motifDecision: string | null;
  isbnAttribueLe: string | null;
  depotBibliothequeLe: string | null;
  exemplairesBibliotheque: number | null;
  motifRetrait: string | null;
  avis: AvisLecture[];
  pieces: PiecePublication[];
}
