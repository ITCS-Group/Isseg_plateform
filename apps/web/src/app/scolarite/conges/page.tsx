"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { CongeScolarite } from "@/lib/types/conges-scolarite";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  LinkButton,
  PRIMARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { CongesTable } from "../_components/CongesTable";
import { CONGE_SCOLARITE_BADGES, peutSaisirConges, STATUTS_CONGE } from "../_lib/conges";
import { Formulaire } from "@/components/formulaire/Formulaire";

/**
 * Demandes de congé académique — GET /conges-academiques (paginé). Le
 * statut initial vient de l'URL (`?statut=`), posé par le tableau de bord.
 */
function CongesListe() {
  const { accessToken, user } = useAuthStore();
  const statutUrl = useSearchParams().get("statut") ?? "";
  const [statut, setStatut] = useState(STATUTS_CONGE.some((s) => s === statutUrl) ? statutUrl : "");
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");

  const params: Record<string, string> = {};
  if (statut) params.statut = statut;
  if (q) params.q = q;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<CongeScolarite>(
    "/conges-academiques",
    { token: accessToken, limit: 20, params, enabled: !!accessToken },
  );

  /** Tout changement de filtre revient à la première page. */
  function filtrer(appliquer: () => void) {
    appliquer();
    setPage(1);
  }

  function rechercher(e: FormEvent) {
    e.preventDefault();
    filtrer(() => setQ(saisie.trim()));
  }

  return (
    <div>
      <PageHeader
        title="Congés académiques"
        description="Demandes constituées par la Scolarité, décidées par la direction."
        action={
          peutSaisirConges(user?.roles ?? []) && (
            <LinkButton href="/scolarite/conges/nouveau">Nouvelle demande</LinkButton>
          )
        }
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Étudiant" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie}
                onChange={(e) => {
                  setSaisie(e.target.value);
                  if (e.target.value === "" && q) filtrer(() => setQ(""));
                }}
                placeholder="Nom, prénom ou matricule"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </Formulaire>
        <div className="mt-3">
          <Field label="Statut" htmlFor="filtre-statut">
            <select
              id="filtre-statut"
              value={statut}
              onChange={(e) => filtrer(() => setStatut(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Tous</option>
              {STATUTS_CONGE.map((s) => (
                <option key={s} value={s}>
                  {CONGE_SCOLARITE_BADGES[s].label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des demandes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message="Aucune demande ne correspond à ces critères." />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          <CongesTable conges={data} base="/scolarite/conges" />
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="demande(s)" />}
        </>
      )}
    </div>
  );
}

export default function CongesScolaritePage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des demandes…" />}>
      <CongesListe />
    </Suspense>
  );
}
