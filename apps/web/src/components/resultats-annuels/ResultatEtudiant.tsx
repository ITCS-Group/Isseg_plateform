"use client";

import { useAuthStore } from "@/lib/auth";
import type { ResultatAnnuel } from "@/lib/types/notes-etudiant";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { DetailResultat } from "./DetailResultat";

/** Résultat d'un étudiant pour une année, cours par cours — GET /resultats-annuels/etudiants/:etudiantId. */
export function ResultatEtudiant({
  base,
  classeId,
  anneeId,
  etudiantId,
}: {
  base: string;
  classeId: string;
  anneeId: string;
  etudiantId: string;
}) {
  const { accessToken } = useAuthStore();
  const {
    data: r,
    status,
    error,
    reload,
  } = useResource<ResultatAnnuel>(
    `/resultats-annuels/etudiants/${encodeURIComponent(etudiantId)}?anneeId=${encodeURIComponent(anneeId)}`,
    accessToken,
  );

  return (
    <div>
      <BackLink href={`${base}/${classeId}/${anneeId}`} label="Retour à la classe" />
      {status === "loading" && <LoadingState label="Calcul du résultat…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && r && (
        <>
          <div className="mt-3">
            <PageHeader
              title={`${r.prenom} ${r.nom}`}
              description={[r.matricule ?? r.ine, r.classeLibelle, r.anneeLibelle].filter(Boolean).join(" · ")}
            />
          </div>
          <DetailResultat resultat={r} />
        </>
      )}
    </div>
  );
}
