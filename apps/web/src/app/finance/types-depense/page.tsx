"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { TypeDepense } from "@/lib/types/engagements";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { ReferenceForm } from "../_components/ReferenceForm";
import { TypeDepenseCarte } from "../_components/TypeDepenseCarte";
import { peutGererTypes, type ContenuReference } from "../_lib/types-depense";

/** Création d'un type — POST /types-depense. Son code unique empêche un doublon après une réponse perdue. */
function NouveauType({ onDone, onCancel }: { onDone: (message: string) => void; onCancel: () => void }) {
  const { submitting, error, run } = useSubmit();

  async function creer({ libelle, description, ordre }: ContenuReference, code: string) {
    const corps = { code, libelle, ordre, ...(description ? { description } : {}) };
    if (await run("/types-depense", "POST", corps)) {
      onDone("Type créé : il est proposé dans les dossiers. Ouvrez-le pour indiquer les pièces exigées.");
    }
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-nouveau">
      <h2 id="titre-nouveau" className="text-base font-semibold text-navy">
        Nouveau type de dépense
      </h2>
      <ReferenceForm submitLabel="Créer le type" pending={submitting} onSubmit={creer} onCancel={onCancel} />
      {error && <ErrorState message={error} />}
    </section>
  );
}

/** Types de dépense et pièces exigées pour chacun — GET /types-depense (paginé). */
export default function TypesDepensePage() {
  const { accessToken, user } = useAuthStore();
  const gestion = peutGererTypes(user?.roles ?? []);
  const [actif, setActif] = useState("true");
  const [creation, setCreation] = useState(false);
  const [succes, setSucces] = useState("");

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<TypeDepense>("/types-depense", {
    token: accessToken,
    limit: 20,
    params: { actif },
    enabled: !!accessToken,
  });

  function termine(message: string) {
    setSucces(message);
    refetch();
  }

  return (
    <div>
      <PageHeader
        title="Types de dépense"
        description="Pièces à joindre selon le type de dépense d'un dossier d'engagement."
        action={
          gestion &&
          !creation && (
            <button
              type="button"
              onClick={() => {
                setSucces("");
                setCreation(true);
              }}
              className={PRIMARY_BUTTON_CLASS}
            >
              Nouveau type
            </button>
          )
        }
      />
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {creation && (
        <NouveauType
          onDone={(message) => {
            setCreation(false);
            termine(message);
          }}
          onCancel={() => {
            setCreation(false);
            // Après une réponse perdue, le type existe peut-être déjà.
            refetch();
          }}
        />
      )}

      <div className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 sm:max-w-xs">
        <Field label="Types" htmlFor="filtre-actif">
          <select
            id="filtre-actif"
            value={actif}
            onChange={(e) => {
              setActif(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="true">Proposés</option>
            <option value="false">Retirés</option>
          </select>
        </Field>
      </div>

      {/* La liste reste en place pendant une actualisation : une saisie ouverte n'est pas perdue. */}
      {status === "loading" && !data && <LoadingState label="Chargement des types de dépense…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={actif === "true" ? "Aucun type de dépense enregistré." : "Aucun type retiré."} />
      )}
      {data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3" aria-busy={status === "loading"}>
            {data.map((t) => (
              <TypeDepenseCarte key={t.id} type={t} gestion={gestion} onDone={termine} />
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="type(s)" />}
        </>
      )}
    </div>
  );
}
