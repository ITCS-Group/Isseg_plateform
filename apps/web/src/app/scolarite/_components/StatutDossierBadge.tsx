import type { StatutDossier } from "@/lib/types/inscriptions";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { STATUT_DOSSIER_LABELS, STATUT_DOSSIER_STYLES } from "../_lib/inscriptions";

export function StatutDossierBadge({ statut }: { statut: StatutDossier }) {
  return <StatusBadge label={STATUT_DOSSIER_LABELS[statut]} className={STATUT_DOSSIER_STYLES[statut]} />;
}
