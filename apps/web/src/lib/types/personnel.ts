/** Miroir partiel de PersonnelResponseDto — GET /personnels. */
export interface Personnel {
  id: string;
  nom: string;
  prenom: string;
  matricule: string;
  poste: string;
  departement: { id: string; nom: string } | null;
}
