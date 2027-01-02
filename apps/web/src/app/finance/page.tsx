"use client";

import { useAuthStore } from "@/lib/auth";
import { GroupeCompteurs, GroupesCompteurs } from "@/components/GroupeCompteurs";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { compteursEngagements, PAGE_ENGAGEMENTS } from "./_lib/engagements";
import {
  API_LIQUIDATIONS,
  compteursLiquidations,
  litLiquidations,
  PAGE_LIQUIDATIONS,
} from "./_lib/liquidations";
import { API_RECETTES, COMPTEURS_RECETTES, PAGE_RECETTES } from "./_lib/recettes";
import { API_SUBVENTIONS, COMPTEURS_SUBVENTIONS, PAGE_SUBVENTIONS } from "./_lib/subventions";

/** Tableau de bord de la chaîne de dépense, commun à ses acteurs. */
export default function FinanceDashboardPage() {
  const { user } = useAuthStore();
  const roles = user?.roles ?? [];
  return (
    <div>
      <PageHeader title="Tableau de bord" description="Ce qui vous attend, et où en sont les autres dossiers." />
      <GroupesCompteurs>
        <GroupeCompteurs
          id="titre-engagements"
          titre="Engagements de dépense"
          api="/engagements-depense"
          page={PAGE_ENGAGEMENTS}
          compteurs={compteursEngagements(roles)}
        />
        {litLiquidations(roles) && (
          <GroupeCompteurs
            id="titre-liquidations"
            titre="Liquidations et mandats"
            api={API_LIQUIDATIONS}
            page={PAGE_LIQUIDATIONS}
            compteurs={compteursLiquidations(roles)}
          />
        )}
        <GroupeCompteurs
          id="titre-subventions"
          titre="Subventions de l'État"
          api={API_SUBVENTIONS}
          page={PAGE_SUBVENTIONS}
          compteurs={COMPTEURS_SUBVENTIONS}
        />
        <GroupeCompteurs
          id="titre-recettes"
          titre="Ordres de recettes"
          api={API_RECETTES}
          page={PAGE_RECETTES}
          compteurs={COMPTEURS_RECETTES}
        />
      </GroupesCompteurs>
    </div>
  );
}
