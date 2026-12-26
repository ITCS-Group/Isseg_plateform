import type { InstanceCircuit } from "@/lib/types/conges-scolarite";

// Miroirs partiels de apps/api/src/scolarite/abandon/dto et apps/api/src/circuits/dto/circuits.dto.ts

export type StatutAbandon = "CONSTATE" | "REPRISE_DEMANDEE" | "REPRISE_ACCORDEE" | "REPRISE_REFUSEE";

/** Ligne de GET /abandons et de GET /abandons/miens. */
export interface Abandon {
  id: string;
  statut: StatutAbandon;
  dateConstat: string;
  dateDemandeReprise: string | null;
  dateDecisionReprise: string | null;
  etudiant: { id: string; matricule: string | null; nom: string; prenom: string };
  annee: { id: string; libelle: string };
  /** Le compte peut demander la reprise dans l'état actuel. */
  repriseDemandable: boolean;
}

/** GET /abandons/:id. */
export interface AbandonDetail extends Abandon {
  classe: { id: string; libelle: string; niveau: string } | null;
  /** Dernière demande de reprise ; `etapeEnCours` est un libellé, nul une fois la demande close. */
  circuit: { instanceId: string; etapeEnCours: string | null; echeance: string | null } | null;
}

export interface EtapeReprise {
  code: string;
  libelle: string;
  nature: "AVIS" | "DECISION" | "TRAITEMENT";
  roles: string[];
}

/** Ligne de GET /circuits/a-traiter et de GET /circuits/instances. */
export interface RepriseLigne {
  id: string;
  /** Intitulé lisible : nom de l'étudiant et année. */
  objet: string;
  entityId: string;
  statut: "EN_COURS" | "TERMINE" | "ANNULE";
  issue: "ACCORDE" | "REFUSE" | null;
  etapeCourante: EtapeReprise | null;
  echeance: string | null;
  enRetard: boolean;
  createdAt: string;
}

/** GET /circuits/instances/:id, pour une demande de reprise. */
export interface Reprise extends RepriseLigne, Omit<InstanceCircuit, "id" | "entityId" | "etapes"> {
  etapes: EtapeReprise[];
  motifAnnulation: string | null;
  closLe: string | null;
}
