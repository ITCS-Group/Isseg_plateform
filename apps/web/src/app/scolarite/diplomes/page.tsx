"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { DiplomeInstruit } from "@/lib/types/diplomes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, LinkButton } from "@/app/bibliotheque/_components/ui";
import { DiplomesTable } from "../_components/DiplomesTable";
import { badgeDiplome, STATUT_DIPLOME_LABELS, STATUTS_DIPLOME } from "../_lib/diplomes";

/**
 * Diplômes — GET /diplomes (paginé). Le statut initial vient de l'URL
 * (`?statut=`), posé par le tableau de bord.
 */
function DiplomesListe() {
  const { accessToken } = useAuthStore();
  const statutUrl = useSearchParams().get("statut") ?? "";
  const [statut, setStatut] = useState(STATUTS_DIPLOME.some((s) => s === statutUrl) ? statutUrl : "");

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<DiplomeInstruit>("/diplomes", {
    token: accessToken,
    limit: 20,
    params: statut ? { statut } : {},
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader
        title="Diplômes"
        description="Élaborés ici, signés par le chef de département puis par la direction."
        action={<LinkButton href="/scolarite/diplomes/nouveau">Nouveau diplôme</LinkButton>}
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Field label="Statut" htmlFor="filtre-statut">
          <select
            id="filtre-statut"
            value={statut}
            onChange={(e) => {
              setStatut(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">Tous</option>
            {STATUTS_DIPLOME.map((s) => (
              <option key={s} value={s}>
                {STATUT_DIPLOME_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement des diplômes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={statut ? "Aucun diplôme dans cet état." : "Aucun diplôme élaboré."} />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          <DiplomesTable diplomes={data} base="/scolarite/diplomes" badge={badgeDiplome} />
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="diplôme(s)" />}
        </>
      )}
    </div>
  );
}

export default function DiplomesScolaritePage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des diplômes…" />}>
      <DiplomesListe />
    </Suspense>
  );
}
