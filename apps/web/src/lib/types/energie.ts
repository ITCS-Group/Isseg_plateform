// Miroirs partiels de apps/api/src/energie/dto/energie.dto.ts

import type { LocalResume } from "@/components/LocalPicker";

/** Volumes en litres et montants en francs guinéens, en chaînes décimales : jamais un nombre flottant. */
export interface GroupeElectrogene {
  id: string;
  code: string;
  libelle: string;
  local: LocalResume | null;
  capaciteLitres: string;
  /** Seuil propre au groupe ; `null` : celui de la configuration. */
  seuilAlerteLitres: string | null;
  seuilEffectifLitres: string;
  niveauActuelLitres: string | null;
  dernierReleveLe: string | null;
  alerteActive: boolean;
  actif: boolean;
  version: number;
}

export type TypeReleve = "NIVEAU" | "APPROVISIONNEMENT";

export interface ReleveCarburant {
  id: string;
  type: TypeReleve;
  releveLe: string;
  niveauLitres: string;
  quantiteLitres: string | null;
  montant: string | null;
  fournisseur: string | null;
  observations: string | null;
  annuleLe: string | null;
  motifAnnulation: string | null;
}

export interface ReleveEtGroupe {
  releve: ReleveCarburant;
  groupe: GroupeElectrogene;
}

export interface BilanEnergie {
  nombreReleves: number;
  niveauDebutLitres: string | null;
  niveauFinLitres: string | null;
  /** `null` avec moins de deux relevés. */
  consommationLitres: string | null;
  approvisionnements: { nombre: number; litres: string; montant: string };
  coupures: { nombre: number; enCours: number; dureeTotaleMinutes: number; avecGroupeDemarre: number };
}

export interface CoupureCourant {
  id: string;
  debut: string;
  /** `null` : coupure en cours. */
  fin: string | null;
  dureeMinutes: number | null;
  groupe: { id: string; code: string; libelle: string } | null;
  groupeDemarre: boolean;
  observations: string | null;
  annuleeLe: string | null;
  motifAnnulation: string | null;
  version: number;
}
