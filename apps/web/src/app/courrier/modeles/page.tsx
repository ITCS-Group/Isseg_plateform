"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { ContenuModele, ModeleActe } from "@/lib/types/projets-actes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { ModeleCarte } from "../_components/ModeleCarte";
import { ModeleForm } from "../_components/ModeleForm";
import { peutRediger } from "../_lib/projets-actes";

/** Création d'un modèle — POST /modeles-actes. Son code unique empêche un doublon après une réponse perdue. */
function NouveauModele({ onDone, onCancel }: { onDone: (message: string) => void; onCancel: () => void }) {
  const { submitting, error, run } = useSubmit();

  async function creer(contenu: ContenuModele, code: string) {
    const modele = await run<ModeleActe>("/modeles-actes", "POST", { code, ...contenu });
    if (modele) onDone("Modèle créé : il est proposé pour les nouveaux projets.");
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-nouveau">
      <h2 id="titre-nouveau" className="text-base font-semibold text-navy">
        Nouveau modèle
      </h2>
      <ModeleForm submitLabel="Créer le modèle" pending={submitting} onSubmit={creer} onCancel={onCancel} />
      {error && <ErrorState message={error} />}
    </section>
  );
}

/** Modèles de rédaction des actes — GET /modeles-actes (paginé). */
export default function ModelesActesPage() {
  const { accessToken, user } = useAuthStore();
  const redaction = peutRediger(user?.roles ?? []);
  const [actif, setActif] = useState("true");
  const [creation, setCreation] = useState(false);
  const [succes, setSucces] = useState("");

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ModeleActe>("/modeles-actes", {
    token: accessToken,
    limit: 20,
    params: { actif },
    enabled: !!accessToken,
  });

  function termine(message: string) {
    setCreation(false);
    setSucces(message);
    refetch();
  }

  return (
    <div>
      <PageHeader
        title="Modèles d'actes"
        description="Textes de départ proposés pour les projets d'actes."
        action={
          redaction &&
          !creation && (
            <button
              type="button"
              onClick={() => {
                setSucces("");
                setCreation(true);
              }}
              className={PRIMARY_BUTTON_CLASS}
            >
              Nouveau modèle
            </button>
          )
        }
      />
      {succes && <SuccessMessage>{succes}</SuccessMessage>}
      {creation && <NouveauModele onDone={termine} onCancel={() => setCreation(false)} />}

      <div className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 sm:max-w-xs">
        <Field label="Modèles" htmlFor="filtre-actif">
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
      {status === "loading" && !data && <LoadingState label="Chargement des modèles…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={actif === "true" ? "Aucun modèle proposé." : "Aucun modèle retiré."} />
      )}
      {data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3" aria-busy={status === "loading"}>
            {data.map((m) => (
              <ModeleCarte
                key={m.id}
                modele={m}
                redaction={redaction}
                onDone={termine}
                onRefresh={refetch}
                refreshing={status === "loading"}
              />
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="modèle(s)" />}
        </>
      )}
    </div>
  );
}
