"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { DiplomeInstruit } from "@/lib/types/diplomes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { DiplomesTable } from "@/app/scolarite/_components/DiplomesTable";
import type { Signataire } from "./signataire";

/**
 * Diplômes — GET /diplomes (paginé). Sans `?statut=`, la liste s'ouvre sur
 * ceux qui attendent la signature du signataire.
 */
function DiplomesListe({ signataire }: { signataire: Signataire }) {
  const { aSigner, badges } = signataire;
  const { accessToken } = useAuthStore();
  const statutUrl = useSearchParams().get("statut");
  const [statut, setStatut] = useState<string>(statutUrl && Object.hasOwn(badges, statutUrl) ? statutUrl : aSigner);

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<DiplomeInstruit>("/diplomes", {
    token: accessToken,
    limit: 20,
    params: statut ? { statut } : {},
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader title="Diplômes" description={signataire.description} />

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
            {Object.entries(badges).map(([s, { label }]) => (
              <option key={s} value={s}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement des diplômes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            !statut
              ? signataire.aucun
              : statut === aSigner
                ? "Aucun diplôme n'attend votre signature."
                : "Aucun diplôme dans cet état."
          }
        />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          <DiplomesTable diplomes={data} base={signataire.base} badge={(d) => badges[d.statut]} />
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="diplôme(s)" />}
        </>
      )}
    </div>
  );
}

/** Liste des diplômes, commune aux deux signataires. */
export function DiplomesSignataire({ signataire }: { signataire: Signataire }) {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des diplômes…" />}>
      <DiplomesListe signataire={signataire} />
    </Suspense>
  );
}
