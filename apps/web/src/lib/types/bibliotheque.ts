/**
 * Types miroir des DTO backend du module Bibliothèque
 * (apps/api/src/bibliotheque/**). Les dates JSON arrivent en `string` (ISO),
 * jamais en `Date` — conversion à faire uniquement à l'affichage.
 */

// Enums — miroir exact de apps/api/prisma/schema.prisma
export type StatutOuvrage = "DISPONIBLE" | "EMPRUNTE" | "RESERVE" | "EN_MAINTENANCE" | "PERDU";

export type StatutEmprunt = "EN_COURS" | "RETOURNE" | "EN_RETARD" | "PERDU";

export type TypeAbonne = "ETUDIANT_L1_L2" | "ETUDIANT_L3_M2" | "ENSEIGNANT" | "PERSONNEL_ADMIN";

export type TypeDocumentAcademique = "THESE" | "MEMOIRE_LICENCE" | "MEMOIRE_MASTER";

export type StatutReservation = "EN_ATTENTE" | "HONOREE" | "EXPIREE" | "ANNULEE";

// Miroir de OuvrageResponseDto (apps/api/src/bibliotheque/ouvrages/dto/ouvrage.response.dto.ts)
export interface OuvrageResponseDto {
  id: string;
  isbn: string | null;
  titre: string;
  auteur: string;
  editeur: string;
  anneeEdition: number;
  cote: string;
  classificationDewey: string | null;
  matieres: string[];
  salle: string;
  etagere: string;
  nombreExemplaires: number;
  exemplairesDisponibles: number;
  statut: StatutOuvrage;
  sectionId: string;
  sectionNom: string;
  createdAt: string;
  updatedAt: string;
}

// Miroir de CreateOuvrageDto (apps/api/src/bibliotheque/ouvrages/dto/create-ouvrage.dto.ts)
export interface CreateOuvrageBody {
  isbn?: string;
  titre: string;
  auteur: string;
  editeur: string;
  anneeEdition: number;
  cote: string;
  classificationDewey?: string;
  matieres: string[];
  salle: string;
  etagere: string;
  nombreExemplaires: number;
  sectionId: string;
}

// Miroir de UpdateOuvrageDto (apps/api/src/bibliotheque/ouvrages/dto/update-ouvrage.dto.ts)
export type UpdateOuvrageBody = Partial<CreateOuvrageBody> & { statut?: StatutOuvrage };

// Miroir de EmpruntResponseDto (apps/api/src/bibliotheque/emprunts/dto/emprunt.response.dto.ts)
export interface EmpruntResponseDto {
  id: string;
  ouvrageId: string;
  ouvrageTitre: string;
  emprunteurId: string;
  emprunteurNom: string;
  emprunteurPrenom: string;
  dateEmprunt: string;
  dateRetourPrevue: string;
  dateRetourEffectif: string | null;
  renouvellementsRestants: number;
  statut: StatutEmprunt;
  retardJours: number;
  montantPenalite: number;
  penalitesPayees: boolean;
  createdAt: string;
  updatedAt: string;
}

// Miroir de CreateEmpruntDto (apps/api/src/bibliotheque/emprunts/dto/create-emprunt.dto.ts)
export interface CreateEmpruntBody {
  ouvrageId: string;
  /** UUID de l'Utilisateur emprunteur (et non de l'Abonne). */
  emprunteurId: string;
}

// Miroir de AbonneResponseDto (apps/api/src/bibliotheque/abonnes/dto/abonne.response.dto.ts)
export interface AbonneResponseDto {
  id: string;
  utilisateurId: string;
  utilisateurNom: string;
  utilisateurPrenom: string;
  typeAbonne: TypeAbonne;
  dateDebut: string;
  dateFin: string | null;
  statutActif: boolean;
  limiteEmprunts: number;
  dureePretJours: number;
  createdAt: string;
  updatedAt: string;
}

// Miroir de CreateAbonneDto (apps/api/src/bibliotheque/abonnes/dto/create-abonne.dto.ts)
export interface CreateAbonneBody {
  utilisateurId: string;
  typeAbonne: TypeAbonne;
}

// Miroir de ReservationResponseDto (apps/api/src/bibliotheque/reservations/dto/reservation.response.dto.ts)
export interface ReservationResponseDto {
  id: string;
  ouvrageId: string;
  ouvrageTitre: string;
  abonneId: string;
  dateReservation: string;
  statut: StatutReservation;
  createdAt: string;
  updatedAt: string;
}

// Miroir de DocumentAcademiqueResponseDto
// (apps/api/src/bibliotheque/documents-academiques/dto/document-academique.response.dto.ts)
export interface DocumentAcademiqueResponseDto {
  id: string;
  type: TypeDocumentAcademique;
  titre: string;
  anneeUniversitaire: string;
  filiere: string;
  niveau: string;
  urlPdf: string;
  motsCles: string[];
  resume: string;
  diffusionAutorisee: boolean;
  embargoJusqua: string | null;
  nombreTelechargements: number;
  nombreVues: number;
  auteurId: string;
  auteurNom: string;
  auteurPrenom: string;
  directeurMemoireId: string | null;
  createdAt: string;
  updatedAt: string;
}

// Miroir de CreateDocumentAcademiqueDto
export interface CreateDocumentAcademiqueBody {
  type: TypeDocumentAcademique;
  titre: string;
  anneeUniversitaire: string;
  filiere: string;
  niveau: string;
  urlPdf: string;
  motsCles: string[];
  resume: string;
  diffusionAutorisee?: boolean;
  /** Date ISO. */
  embargoJusqua?: string;
  /** UUID de l'Etudiant auteur (et non de l'Utilisateur). */
  auteurId: string;
  /** UUID de l'Enseignant directeur de mémoire. */
  directeurMemoireId?: string;
}

// Miroir de UpdateDocumentAcademiqueDto — sous-ensemble volontairement
// restreint côté backend (pas d'auteur, d'année, de filière, de niveau ni d'URL).
export interface UpdateDocumentAcademiqueBody {
  type?: TypeDocumentAcademique;
  titre?: string;
  resume?: string;
  motsCles?: string[];
  diffusionAutorisee?: boolean;
  embargoJusqua?: string;
  directeurMemoireId?: string;
}

// Miroir de BibliothequeStatsResponseDto (apps/api/src/bibliotheque/stats/dto/bibliotheque-stats.response.dto.ts)
export interface BibliothequeStatsResponseDto {
  totalOuvrages: number;
  totalExemplaires: number;
  exemplairesDisponibles: number;
  empruntsEnCours: number;
  empruntsEnRetard: number;
  reservationsEnAttente: number;
  totalAbonnes: number;
  totalDocumentsAcademiques: number;
}
