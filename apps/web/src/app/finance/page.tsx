"use client";

import { useAuthStore } from "@/lib/auth";
import { GroupeCompteurs } from "@/components/GroupeCompteurs";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { compteursEngagements, PAGE_ENGAGEMENTS } from "./_lib/engagements";

/** Tableau de bord de la chaîne de dépense, commun à ses acteurs. */
export default function FinanceDashboardPage() {
  const { user } = useAuthStore();
  return (
    <div>
      <PageHeader title="Tableau de bord" description="Ce qui vous attend, et où en sont les autres dossiers." />
      <GroupeCompteurs
        id="titre-engagements"
        titre="Engagements de dépense"
        api="/engagements-depense"
        page={PAGE_ENGAGEMENTS}
        compteurs={compteursEngagements(user?.roles ?? [])}
      />
    </div>
  );
}
