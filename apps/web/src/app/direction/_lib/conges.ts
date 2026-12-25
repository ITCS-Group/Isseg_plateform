import type { CongeScolariteDetail } from "@/lib/types/conges-scolarite";
import { CONGE_SCOLARITE_BADGES, ETAPE_AVIS_SCOLARITE } from "@/app/scolarite/_lib/conges";

/** Code du circuit et de l'étape que la direction décide (apps/api/src/circuits/circuits.definitions.ts). */
export const CIRCUIT_CONGE = "CONGE_ACADEMIQUE";
export const ETAPE_DECISION = "DECISION";

/** Vue par défaut de la liste : les demandes qui attendent la direction, et elle seule. */
export const VUE_A_DECIDER = "A_DECIDER";

/** États dits du point de vue de la direction : ce qu'on attend d'elle. */
export function badgeCongeDirection(c: Pick<CongeScolariteDetail, "statut" | "circuit">) {
  const attente = CONGE_SCOLARITE_BADGES.EN_INSTRUCTION.className;
  if (c.statut === "EN_INSTRUCTION" && c.circuit?.etapeEnCours === ETAPE_DECISION) {
    return { label: "À décider", className: attente };
  }
  if (c.statut === "EN_INSTRUCTION" && c.circuit?.etapeEnCours === ETAPE_AVIS_SCOLARITE) {
    return { label: "Attend l'avis de la Scolarité", className: CONGE_SCOLARITE_BADGES.BROUILLON.className };
  }
  return CONGE_SCOLARITE_BADGES[c.statut];
}
