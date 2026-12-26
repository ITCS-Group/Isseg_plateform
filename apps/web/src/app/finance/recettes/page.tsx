"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  LinkButton,
  PRIMARY_BUTTON_CLASS,
  StatusBadge,
} from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { OrdreRecettes } from "@/lib/types/recettes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatMontant } from "../_lib/engagements";
import {
  API_RECETTES,
  badgeRecette,
  LIMITES_RECETTE,
  ORIGINE_LABELS,
  ORIGINES,
  PAGE_RECETTES,
  saisitRecettes,
  STATUT_RECETTE_LABELS,
  STATUTS_RECETTE,
} from "../_lib/recettes";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Ordres de recettes — GET /ordres-recettes (paginé). L'état initial vient de l'URL (`?statut=`). */
function Ordres() {
  const { accessToken, user } = useAuthStore();
  const roles = user?.roles ?? [];
  const statutUrl = useSearchParams().get("statut") ?? "";
  const [statut, setStatut] = useState(STATUTS_RECETTE.some((s) => s === statutUrl) ? statutUrl : "");
  const [origine, setOrigine] = useState("");
  const [saisie, setSaisie] = useState({ q: "", exercice: "" });
  const [recherche, setRecherche] = useState(saisie);

  const params: Record<string, string> = {};
  if (statut) params.statut = statut;
  if (origine) params.origine = origine;
  if (recherche.q) params.q = recherche.q;
  if (recherche.exercice) params.exercice = recherche.exercice;
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<OrdreRecettes>(API_RECETTES, {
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
    filtrer(() => setRecherche({ q: saisie.q.trim(), exercice: saisie.exercice }));
  }

  return (
    <div>
      <PageHeader
        title="Ordres de recettes"
        description="De la saisie par la DAF au constat du recouvrement."
        action={saisitRecettes(roles) && <LinkButton href={`${PAGE_RECETTES}/nouveau`}>Nouvel ordre</LinkButton>}
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Ordre" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie.q}
                onChange={(e) => setSaisie({ ...saisie, q: e.target.value })}
                placeholder="Numéro, objet ou partie versante"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <div className="lg:w-32">
            <Field label="Exercice" htmlFor="filtre-exercice">
              <input
                id="filtre-exercice"
                type="number"
                min={LIMITES_RECETTE.exerciceMin}
                max={LIMITES_RECETTE.exerciceMax}
                value={saisie.exercice}
                onChange={(e) => setSaisie({ ...saisie, exercice: e.target.value })}
                placeholder="Tous"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </Formulaire>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="État" htmlFor="filtre-statut">
            <select
              id="filtre-statut"
              value={statut}
              onChange={(e) => filtrer(() => setStatut(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Tous</option>
              {STATUTS_RECETTE.map((s) => (
                <option key={s} value={s}>
                  {STATUT_RECETTE_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Origine" htmlFor="filtre-origine">
            <select
              id="filtre-origine"
              value={origine}
              onChange={(e) => filtrer(() => setOrigine(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Toutes</option>
              {ORIGINES.map((o) => (
                <option key={o} value={o}>
                  {ORIGINE_LABELS[o]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des ordres…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Aucun ordre ne correspond." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((o) => (
              <li key={o.id}>
                <Link
                  href={`${PAGE_RECETTES}/${o.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block break-words font-medium text-navy">{o.objet}</span>
                    <span className="mt-1 block text-sm font-medium tabular-nums text-navy">
                      {formatMontant(o.montant)}
                    </span>
                    <span className="mt-1 block break-words text-xs text-navy/60">
                      {o.numero ?? "Sans numéro"} · Exercice {o.exercice} · {o.debiteur ?? ORIGINE_LABELS[o.origine]}
                    </span>
                  </span>
                  <span className="shrink-0">
                    <StatusBadge {...badgeRecette(o.statut, roles)} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="ordre(s)" />}
        </>
      )}
    </div>
  );
}

export default function OrdresRecettesPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des ordres…" />}>
      <Ordres />
    </Suspense>
  );
}
