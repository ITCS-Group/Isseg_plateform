"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { Liquidation } from "@/lib/types/liquidations";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { LiquidationsListe } from "../_components/LiquidationsListe";
import { VUE_A_TRAITER } from "../_lib/engagements";
import { API_LIQUIDATIONS, peutLiquider, STATUT_MANDAT_LABELS, STATUTS_MANDAT, suitMandats } from "../_lib/liquidations";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Liquidations et mandats — GET /liquidations-depense (paginé). La vue initiale vient de l'URL (`?statut=`). */
function Liquidations() {
  const { accessToken, user } = useAuthStore();
  const roles = user?.roles ?? [];
  const vueUrl = useSearchParams().get("statut") ?? "";
  const [vue, setVue] = useState(vueUrl === VUE_A_TRAITER || STATUTS_MANDAT.some((s) => s === vueUrl) ? vueUrl : "");
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");

  const params: Record<string, string> = {};
  if (vue === VUE_A_TRAITER) params.aTraiter = "true";
  else if (vue) params.statutMandat = vue;
  if (q) params.q = q;
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Liquidation>(API_LIQUIDATIONS, {
    token: accessToken,
    limit: 20,
    params,
    enabled: !!accessToken,
  });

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
        title="Liquidations et mandats"
        description={
          peutLiquider(roles)
            ? "Un bon s'établit depuis la fiche d'un engagement pris en charge."
            : "Du bon de liquidation au paiement du mandat."
        }
      />
      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Liquidation" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie}
                onChange={(e) => {
                  setSaisie(e.target.value);
                  if (e.target.value === "" && q) filtrer(() => setQ(""));
                }}
                placeholder="Numéro du bon ou de l'engagement, bénéficiaire"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </Formulaire>
        <div className="mt-3 sm:max-w-xs">
          <Field label="Afficher" htmlFor="filtre-statut">
            <select
              id="filtre-statut"
              value={vue}
              onChange={(e) => filtrer(() => setVue(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Toutes les liquidations</option>
              {suitMandats(roles) && <option value={VUE_A_TRAITER}>À traiter par vous</option>}
              {STATUTS_MANDAT.map((s) => (
                <option key={s} value={s}>
                  {STATUT_MANDAT_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des liquidations…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={vue === VUE_A_TRAITER && !q ? "Aucun mandat ne vous attend." : "Aucune liquidation ne correspond."}
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <LiquidationsListe liquidations={data} roles={roles} />
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="liquidation(s)" />}
        </>
      )}
    </div>
  );
}

export default function LiquidationsPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des liquidations…" />}>
      <Liquidations />
    </Suspense>
  );
}
