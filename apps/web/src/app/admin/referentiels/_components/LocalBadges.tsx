import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import type { Local } from "@/lib/types/locaux";

/** État d'un local ; rien à signaler quand il est utilisable. */
export function LocalBadges({ local }: { local: Local }) {
  return (
    <>
      {local.enChantier && <StatusBadge label="En travaux" className="bg-status-orange/10 text-status-orange" />}
      {!local.actif && <StatusBadge label="Désactivé" className="bg-navy/5 text-status-neutral" />}
    </>
  );
}
