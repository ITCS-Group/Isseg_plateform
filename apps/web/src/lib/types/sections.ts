/** Miroirs des DTO des sections académiques (apps/api/src/academic/sections/dto). */

export interface SectionAcademique {
  id: string;
  code: string;
  libelle: string;
  departement: { id: string; code: string; nom: string };
  /** `false` : section prévue, pas encore en fonctionnement. */
  operationnelle: boolean;
  /** `id` : fiche du personnel. */
  chefSection: { id: string; nom: string; prenom: string } | null;
  /** `false` : section désactivée. */
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSectionBody {
  code: string;
  libelle: string;
  departementId: string;
  operationnelle: boolean;
}

export type UpdateSectionBody = Partial<CreateSectionBody & { actif: boolean }>;
