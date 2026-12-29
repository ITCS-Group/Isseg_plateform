/**
 * Types miroir des DTO backend de la messagerie interne
 * (apps/api/src/messagerie/dto).
 */

export interface DestinataireDto {
  id: string;
  nom: string;
  prenom: string;
}

export interface MessageResponseDto {
  id: string;
  expediteurId: string;
  expediteurNom: string;
  expediteurPrenom: string;
  destinataires: DestinataireDto[];
  contenu: string;
  nombrePieces: number;
  reponseAId: string | null;
  /** Première lecture par soi ; null si non lu, ou si l'on n'est pas destinataire. */
  luLe: string | null;
  /** Destinataires qui ont lu ; null si l'on n'est pas l'expéditeur. */
  nombreLectures: number | null;
  date: string;
  createdAt: string;
}

export interface PieceMessage {
  fichierId: string;
  nomOriginal: string;
  typeMime: string;
  taille: number;
}

/** Message d'une discussion — GET /messages/:id/fil. */
export interface MessageDetailResponseDto extends MessageResponseDto {
  pieces: PieceMessage[];
  /** Vide si l'on n'est pas l'expéditeur. */
  lectures: { utilisateurId: string; luLe: string }[];
}

/** Collègue trouvé par GET /messages/destinataires. */
export interface DestinatairePossible extends DestinataireDto {
  poste: string;
  departement: string | null;
}
