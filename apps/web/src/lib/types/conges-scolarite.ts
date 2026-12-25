import type { Conge, CongeDetail, StatutConge } from "@/lib/types/conges-etudiant";

// Miroirs partiels de apps/api/src/scolarite/conges/dto/conges.dto.ts et apps/api/src/circuits/dto/circuits.dto.ts

/** La Scolarité voit aussi les brouillons. */
export type StatutCongeScolarite = StatutConge | "BROUILLON";

/** Ligne de GET /conges-academiques. */
export interface CongeScolarite extends Omit<Conge, "statut"> {
  statut: StatutCongeScolarite;
  etudiant: { id: string; matricule: string | null; nom: string; prenom: string };
  /** Verrou optimiste, renvoyé avec chaque action sur la demande. */
  version: number;
}

/** GET /conges-academiques/:id. */
export interface CongeScolariteDetail extends CongeScolarite, Pick<CongeDetail, "pieces"> {
  circuit: { instanceId: string; etapeEnCours: string | null; echeance: string | null } | null;
}

/** Contenu commun de POST /conges-academiques et PATCH /conges-academiques/:id. */
export interface ContenuConge {
  motif: string;
  justification: string;
  /** Dates seules, AAAA-MM-JJ. */
  dateDebut: string;
  dateFin: string;
}

export type DecisionCircuit = "FAVORABLE" | "DEFAVORABLE" | "ACCORDE" | "REFUSE" | "FAIT";

/** GET /circuits/instances/:id. */
export interface InstanceCircuit {
  id: string;
  entity: string;
  entityId: string;
  initiateurId: string;
  /** Verrou optimiste de l'instruction, distinct de celui de la demande. */
  version: number;
  etapes: { code: string; libelle: string }[];
  decisions: {
    id: string;
    etapeCode: string;
    decision: DecisionCircuit;
    commentaire: string | null;
    createdAt: string;
  }[];
}

/** Ligne de GET /circuits/a-traiter : instruction dont l'étape en cours revient au compte. */
export interface InstanceATraiter {
  id: string;
  /** Intitulé lisible : nature de la demande, nom et matricule. */
  objet: string;
  entityId: string;
  echeance: string | null;
  enRetard: boolean;
}
