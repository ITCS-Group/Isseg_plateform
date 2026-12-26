import { EmptyState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";

export default function EmploiDuTempsPage() {
  return (
    <div>
      <PageHeader title="Emploi du temps" />
      <EmptyState message="L'emploi du temps n'est pas encore disponible dans l'application." />
    </div>
  );
}
