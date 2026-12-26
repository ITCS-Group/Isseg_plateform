import { EmptyState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";

export default function MessagesPage() {
  return (
    <div>
      <PageHeader title="Messages" />
      <EmptyState message="La messagerie n'est pas encore disponible dans l'application." />
    </div>
  );
}
