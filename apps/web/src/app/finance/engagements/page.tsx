"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { Engagement } from "@/lib/types/engagements";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, LinkButton, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { EngagementsTable } from "../_components/EngagementsTable";
import {
  PAGE_ENGAGEMENTS,
  peutConstituer,
  STATUT_ENGAGEMENT_LABELS,
  STATUTS_ENGAGEMENT,
  VUE_A_TRAITER,
} from "../_lib/engagements";
import { Formulaire } from "@/components/formulaire/Formulaire";

/**
 * Dossiers d'engagement — GET /engagements-depense (paginé). La vue initiale
 * vient de l'URL (`?statut=`), posée par le tableau de bord.
 */
function EngagementsListe() {
  const { accessToken, user } = useAuthStore();
  const roles = user?.roles ?? [];
  const vueUrl = useSearchParams().get("statut") ?? "";
  const [vue, setVue] = useState(
    vueUrl === VUE_A_TRAITER || STATUTS_ENGAGEMENT.some((s) => s === vueUrl) ? vueUrl : "",
  );
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");

  const params: Record<string, string> = {};
  if (vue === VUE_A_TRAITER) params.aTraiter = "true";
  else if (vue) params.statut = vue;
  if (q) params.q = q;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Engagement>("/engagements-depense", {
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
        title="Engagements de dépense"
        description="De la constitution du dossier à sa prise en charge par l'agence comptable."
        action={peutConstituer(roles) && <LinkButton href={`${PAGE_ENGAGEMENTS}/nouveau`}>Nouveau dossier</LinkButton>}
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Dossier" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie}
                onChange={(e) => {
                  setSaisie(e.target.value);
                  if (e.target.value === "" && q) filtrer(() => setQ(""));
                }}
                placeholder="Numéro, objet ou bénéficiaire"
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
              <option value="">Tous les dossiers</option>
              <option value={VUE_A_TRAITER}>À traiter par vous</option>
              {STATUTS_ENGAGEMENT.map((s) => (
                <option key={s} value={s}>
                  {STATUT_ENGAGEMENT_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des dossiers…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            vue === VUE_A_TRAITER && !q ? "Aucun dossier ne vous attend." : "Aucun dossier ne correspond à ces critères."
          }
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <EngagementsTable engagements={data} roles={roles} />
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="dossier(s)" />}
        </>
      )}
    </div>
  );
}

export default function EngagementsPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des dossiers…" />}>
      <EngagementsListe />
    </Suspense>
  );
}
