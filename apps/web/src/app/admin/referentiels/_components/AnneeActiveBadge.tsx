import { StatusBadge } from "@/app/bibliotheque/_components/ui";

/** Badge d'état d'une année universitaire (une seule année active à la fois). */
export function AnneeActiveBadge({ estActive }: { estActive: boolean }) {
  return estActive ? (
    <StatusBadge label="Active" className="bg-status-green/10 text-status-green" />
  ) : (
    <StatusBadge label="Inactive" className="bg-status-neutral/10 text-status-neutral" />
  );
}
