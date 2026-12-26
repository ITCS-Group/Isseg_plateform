// Miroirs partiels de apps/api/src/notifications/diffusions/dto/diffusions.dto.ts
// et de apps/api/src/courrier/diffusion-actes/diffusion-actes.dto.ts
import type { Courrier, PieceCourrier } from "./courriers";

export type TypeCible = "ROLE" | "DEPARTEMENT" | "SECTION";
export type PublicCible = "PERSONNEL" | "ETUDIANTS" | "TOUS";
export type StatutAccuse = "ACCUSE" | "NON_ACCUSE" | "LU" | "NON_LU";

/** GET /diffusions/cibles */
export interface CibleDiffusion {
  /** Nom du rôle, ou identifiant du département ou de la section. */
  ref: string;
  libelle: string;
  /** Département d'une section. */
  departement: string | null;
}

/** GET /courriers/:id/diffusions */
export interface Diffusion {
  id: string;
  typeCible: TypeCible;
  cibleRef: string;
  cibleLibelle: string;
  publicCible: PublicCible | null;
  message: string;
  createdAt: string;
  compteurs: { destinataires: number; lues: number; accusees: number };
}

/** GET /diffusions : annonces, et actes diffusés par le compte. */
export interface Annonce extends Diffusion {
  titre: string;
  requiertAccuse: boolean;
}

/** GET /courriers/:id/diffusions/:diffusionId/accuses, GET /diffusions/:id/accuses */
export interface AccuseDestinataire {
  notificationId: string;
  nom: string;
  prenom: string;
  lueLe: string | null;
  accuseLe: string | null;
}

/** Ce qu'un destinataire voit d'un acte : ni observations internes ni historique. */
export type ActeRecuResume = Pick<
  Courrier,
  "id" | "numero" | "rubrique" | "objet" | "dateCourrier" | "statut"
>;

export interface ReceptionActe {
  notificationId: string;
  recuLe: string;
  lueLe: string | null;
  accuseLe: string | null;
}

/** GET /actes-recus : une ligne par réception. */
export interface ActeRecu extends ReceptionActe {
  acte: ActeRecuResume;
}

/** GET /actes-recus/:id */
export interface ActeRecuDetail {
  acte: ActeRecuResume;
  pieces: PieceCourrier[];
  receptions: ReceptionActe[];
}
