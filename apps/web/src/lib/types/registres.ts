// Miroir partiel de apps/api/src/documents/dto/registre.dto.ts — GET /registres-numerotation
export interface RegistreNumerotation {
  id: string;
  code: string;
  libelle: string;
  prefixe: string;
  /** Chiffres de la séquence, complétée par des zéros. */
  chiffres: number;
  actif: boolean;
}
