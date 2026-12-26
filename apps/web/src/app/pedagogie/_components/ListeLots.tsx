"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { LotNotes } from "@/lib/types/lots-notes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { LotsTable } from "./LotsTable";
import { ETAPE_NOTES_LABELS, ETAPES_NOTES, VUE_LOTS_A_DECIDER } from "../_lib/lots-notes";

const TOUS = "TOUS";
const VUES: readonly string[] = [VUE_LOTS_A_DECIDER, TOUS, ...ETAPES_NOTES];

/**
 * Lots de notes du circuit de validation. Sans `?statut=`, ceux qui attendent
 * la décision du compte (GET /lots-notes/a-decider, les plus anciens d'abord) ;
 * sinon ceux d'une étape, ou tous (GET /lots-notes).
 */
function LotsListe({ enseignant }: { enseignant: boolean }) {
  const { accessToken } = useAuthStore();
  const vueUrl = useSearchParams().get("statut") ?? "";
  const [vue, setVue] = useState(VUES.includes(vueUrl) ? vueUrl : VUE_LOTS_A_DECIDER);
  const aDecider = vue === VUE_LOTS_A_DECIDER;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<LotNotes>(
    aDecider ? "/lots-notes/a-decider" : "/lots-notes",
    {
      token: accessToken,
      limit: 20,
      params: aDecider || vue === TOUS ? {} : { etape: vue },
      enabled: !!accessToken,
    },
  );

  return (
    <div>
      <PageHeader
        title={enseignant ? "Suivi des notes" : "Validation des notes"}
        description={
          enseignant
            ? "Notes soumises, ou prêtes à l'être, jusqu'à leur publication. La saisie se fait depuis chaque cours."
            : "Notes d'un cours pour une classe, validées ensemble à chaque étape jusqu'à leur publication."
        }
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Field label="Afficher" htmlFor="filtre-etape">
          <select
            id="filtre-etape"
            value={vue}
            onChange={(e) => {
              setVue(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value={VUE_LOTS_A_DECIDER}>{enseignant ? "À traiter" : "À décider"}</option>
            <option value={TOUS}>Toutes les étapes</option>
            {ETAPES_NOTES.map((e) => (
              <option key={e} value={e}>
                {ETAPE_NOTES_LABELS[e]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement des notes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            aDecider
              ? enseignant
                ? "Aucune note n'attend votre action."
                : "Aucune note n'attend votre décision."
              : vue === TOUS && !enseignant
                ? "Aucune note dans le circuit. Si vous en attendiez, demandez à l'administrateur de vérifier votre section ou votre département dans l'application."
                : "Aucune note à cette étape."
          }
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <LotsTable lots={data} enseignant={enseignant} />
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="lot(s) de notes" />}
        </>
      )}
    </div>
  );
}

/** Commune à l'enseignant (`enseignant`) et aux validateurs. */
export function ListeLots({ enseignant = false }: { enseignant?: boolean }) {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des notes…" />}>
      <LotsListe enseignant={enseignant} />
    </Suspense>
  );
}
