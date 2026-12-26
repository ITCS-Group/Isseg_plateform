import type { StatutEmploi } from "@/lib/types/personnel";

export const PAGE_PERSONNEL = "/rh";

/** Miroir de `ROLES_ECRITURE_PERSONNEL` ; les autres lecteurs n'ont que les choix de personne de leurs écrans. */
export const ROLES_ESPACE_RH = ["RH", "ADMIN"];

export const STATUTS_EMPLOI: Record<StatutEmploi, string> = {
  FONCTIONNAIRE: "Fonctionnaire",
  CONTRACTUEL: "Contractuel",
  VACATAIRE: "Vacataire",
};
