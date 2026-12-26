/**
 * Types miroir des DTO backend des référentiels académiques
 * (apps/api/src/academic/**) : départements, filières, classes et années
 * universitaires. Les dates JSON arrivent en `string` (ISO), jamais en
 * `Date` — conversion à faire uniquement à l'affichage.
 *
 * Les réponses de liste suivent le contrat générique `Paginated<T>`
 * (cf. ../pagination.ts).
 */

// ── Départements ─────────────────────────────────────────────────────────────

// Miroir de DepartementResponseDto (apps/api/src/academic/departements/dto/departement.response.dto.ts)
export interface DepartementResponseDto {
  id: string;
  code: string;
  nom: string;
  description: string;
  directeurId: string | null;
  createdAt: string;
  updatedAt: string;
}

// Miroir de CreateDepartementDto. `directeurId` existe côté API mais n'est pas
// saisi dans l'interface (aucune route de liste du personnel pour le choisir).
export interface CreateDepartementBody {
  code: string;
  nom: string;
  description: string;
}

// Miroir partiel de UpdateDepartementDto (mêmes champs que la création, tous facultatifs).
export type UpdateDepartementBody = Partial<CreateDepartementBody>;

// Miroir de ListDepartementQueryDto (hors page/limit, gérés par usePaginatedFetch).
export interface ListDepartementQuery {
  q?: string;
}

// ── Filières ─────────────────────────────────────────────────────────────────

// Miroir de FiliereDepartementDto
export interface FiliereDepartement {
  code: string;
  nom: string;
}

// Miroir de FiliereResponseDto (apps/api/src/academic/filieres/dto/filiere.response.dto.ts)
export interface FiliereResponseDto {
  id: string;
  code: string;
  nom: string;
  description: string | null;
  departementId: string | null;
  departement: FiliereDepartement | null;
  sectionId: string | null;
  createdAt: string;
  updatedAt: string;
}

// Miroir de CreateFiliereDto
export interface CreateFiliereBody {
  code: string;
  nom: string;
  description?: string;
  departementId?: string;
  /** Du même département que la filière. */
  sectionId?: string;
}

// Miroir de UpdateFiliereDto : `null` vide la description ou détache la filière du département ou de la section.
export interface UpdateFiliereBody {
  code?: string;
  nom?: string;
  description?: string | null;
  departementId?: string | null;
  sectionId?: string | null;
}

// Miroir de ListFiliereQueryDto
export interface ListFiliereQuery {
  q?: string;
  departementId?: string;
}

// ── Classes ──────────────────────────────────────────────────────────────────

// Miroir de ClasseFiliereDto
export interface ClasseFiliere {
  code: string;
  nom: string;
}

// Miroir de ClasseResponseDto (apps/api/src/academic/classes/dto/classe.response.dto.ts)
export interface ClasseResponseDto {
  id: string;
  codeClasse: string;
  libelle: string;
  /** Texte libre en base (ex. L1, L2, L3, M1, M2). */
  niveau: string;
  filiereId: string;
  filiere: ClasseFiliere;
  createdAt: string;
  updatedAt: string;
}

// Miroir de CreateClasseDto
export interface CreateClasseBody {
  codeClasse: string;
  libelle: string;
  niveau: string;
  filiereId: string;
}

// Miroir de UpdateClasseDto (aucun champ ne peut être vidé : colonnes non nulles).
export type UpdateClasseBody = Partial<CreateClasseBody>;

// Miroir de ListClasseQueryDto (`niveau` : correspondance exacte).
export interface ListClasseQuery {
  q?: string;
  filiereId?: string;
  niveau?: string;
}

// ── Années universitaires ────────────────────────────────────────────────────

// Miroir de AnneeUniversitaireResponseDto
// (apps/api/src/academic/annees-universitaires/dto/annee-universitaire.response.dto.ts)
export interface AnneeUniversitaireResponseDto {
  id: string;
  libelle: string;
  dateDebut: string;
  dateFin: string;
  estActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// Miroir de CreateAnneeUniversitaireDto. `estActive` en est volontairement
// absent : l'API le refuse, l'activation passe par POST /:id/activer.
export interface CreateAnneeUniversitaireBody {
  libelle: string;
  /** Date ISO 8601 (AAAA-MM-JJ). */
  dateDebut: string;
  /** Date ISO 8601 (AAAA-MM-JJ), strictement postérieure à `dateDebut`. */
  dateFin: string;
}

// Miroir de UpdateAnneeUniversitaireDto (sans `estActive`, refusé par l'API).
export type UpdateAnneeUniversitaireBody = Partial<CreateAnneeUniversitaireBody>;

// Miroir de ListAnneeUniversitaireQueryDto — transmis en chaîne "true"/"false".
export interface ListAnneeUniversitaireQuery {
  estActive?: "true" | "false";
}
