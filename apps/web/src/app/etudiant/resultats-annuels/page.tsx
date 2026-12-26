"use client";

import { useAuthStore } from "@/lib/auth";
import type { ResultatAnnuel } from "@/lib/types/notes-etudiant";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { DetailResultat } from "@/components/resultats-annuels/DetailResultat";

/**
 * Résultats de la dernière année d'inscription — GET /resultats-annuels/moi.
 * Aucun choix d'année : la liste des années n'est pas ouverte aux étudiants.
 */
export default function ResultatsAnnuelsPage() {
  const { accessToken } = useAuthStore();
  const { data: r, status, error, errorStatus, reload } = useResource<ResultatAnnuel>(
    "/resultats-annuels/moi",
    accessToken,
  );
  // 404 : pas d'inscription ; 409 : barème ou maquette non saisis. Rien à corriger côté étudiant.
  const indisponible = errorStatus === 404 || errorStatus === 409;

  return (
    <div>
      <PageHeader
        title="Résultats de l'année"
        description={r ? `${r.anneeLibelle} · ${r.classeLibelle} · ${r.filiereCode}` : undefined}
      />
      {status === "loading" && <LoadingState label="Chargement de vos résultats…" />}
      {status === "error" &&
        (indisponible ? (
          <EmptyState message={`Vos résultats annuels ne sont pas encore disponibles. ${error}`} />
        ) : (
          <ErrorState message={error} onRetry={reload} />
        ))}
      {status === "ready" && r && <DetailResultat resultat={r} />}
    </div>
  );
}
