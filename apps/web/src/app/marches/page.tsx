"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { formatMontant } from "@/app/finance/_lib/engagements";
import { useAuthStore } from "@/lib/auth";
import type { Marche } from "@/lib/types/marches";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { RetardsMarches } from "./_components/RetardsMarches";
import { API_MARCHES, formatEcheance, labelMarche, PAGE_MARCHES, STATUTS_MARCHE } from "./_lib/marches";
import { badgeMarche, EXERCICE_MAX, EXERCICE_MIN, gereMarches } from "./_lib/plans";
import { Formulaire } from "@/components/formulaire/Formulaire";

const EN_RETARD = "EN_RETARD";

/** Marchés publics — GET /marches (paginé). */
export default function MarchesPage() {
  const { accessToken, user } = useAuthStore();
  const [vue, setVue] = useState("");
  const [saisie, setSaisie] = useState({ q: "", exercice: "" });
  const [recherche, setRecherche] = useState(saisie);
  const gere = gereMarches(user?.roles ?? []);

  const params: Record<string, string> = {};
  if (vue === EN_RETARD) params.enRetard = "true";
  else if (vue) params.statut = vue;
  if (recherche.q) params.q = recherche.q;
  if (recherche.exercice) params.exercice = recherche.exercice;
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Marche>(API_MARCHES, {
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
        title="Marchés publics"
        description={
          gere ? "Un marché s'ouvre depuis une ligne du plan de passation." : "De la passation à la clôture de chaque marché."
        }
      />
      <RetardsMarches gere={gere} onVoir={() => filtrer(() => setVue(EN_RETARD))} />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Marché" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie.q}
                onChange={(e) => setSaisie({ ...saisie, q: e.target.value })}
                placeholder="Référence, objet ou attributaire"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <div className="lg:w-32">
            <Field label="Exercice" htmlFor="filtre-exercice">
              <input
                id="filtre-exercice"
                type="number"
                min={EXERCICE_MIN}
                max={EXERCICE_MAX}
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
        <div className="mt-3 sm:max-w-xs">
          <Field label="Afficher" htmlFor="filtre-statut">
            <select
              id="filtre-statut"
              value={vue}
              onChange={(e) => filtrer(() => setVue(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Tous les marchés</option>
              <option value={EN_RETARD}>En retard</option>
              {STATUTS_MARCHE.map((s) => (
                <option key={s} value={s}>
                  {labelMarche(s)}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des marchés…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Aucun marché ne correspond." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((m) => (
              <li key={m.id}>
                <Link
                  href={`${PAGE_MARCHES}/${m.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block break-words font-medium text-navy">{m.objet}</span>
                    <span className="mt-1 block text-sm font-medium tabular-nums text-navy">
                      {m.montantAttribue
                        ? formatMontant(m.montantAttribue)
                        : `${formatMontant(m.ligne.montantEstime)} estimés`}
                    </span>
                    <span className="mt-1 block break-words text-xs text-navy/60">
                      {m.reference ?? "Sans référence"} · Exercice {m.ligne.exercice}
                      {m.titulaire && ` · ${m.titulaire}`}
                    </span>
                    {m.echeanceEtape && (
                      <span className={`mt-1 block text-xs ${m.enRetard ? "text-status-red" : "text-navy/60"}`}>
                        {m.enRetard
                          ? `En retard de ${m.joursRetard} jour(s)`
                          : `Étape à finir le ${formatEcheance(m.echeanceEtape)}`}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0">
                    <StatusBadge {...badgeMarche(m.statut)} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="marché(s)" />}
        </>
      )}
    </div>
  );
}
