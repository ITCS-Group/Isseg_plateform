"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, LinkButton, SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { Publication } from "@/lib/types/publications";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import {
  API_PUBLICATIONS,
  badgePublication,
  decidePublications,
  gerePublications,
  natureDe,
  PAGE_PUBLICATIONS,
  STATUTS_PUBLICATION,
  TYPE_PUBLICATION_LABELS,
  TYPES_PUBLICATION,
} from "./_lib/publications";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Publications suivies par le service des Éditions — GET /publications (paginé). */
export default function PublicationsPage() {
  const { accessToken, user } = useAuthStore();
  const roles = user?.roles ?? [];
  const gere = gerePublications(roles);
  // Qui ne fait que décider arrive sur les publications que le comité examine.
  const [filtres, setFiltres] = useState({
    statut: decidePublications(roles) && !gere ? "EN_LECTURE" : "",
    type: "",
    q: "",
  });
  const [recherche, setRecherche] = useState("");

  const params: Record<string, string> = Object.fromEntries(Object.entries(filtres).filter(([, v]) => v));
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Publication>(API_PUBLICATIONS, {
    token: accessToken,
    limit: 20,
    params,
    enabled: !!accessToken,
  });

  /** Tout changement de filtre revient à la première page. */
  function filtrer(champ: keyof typeof filtres, valeur: string) {
    setFiltres({ ...filtres, [champ]: valeur });
    setPage(1);
  }

  function chercher(e: FormEvent) {
    e.preventDefault();
    filtrer("q", recherche.trim());
  }

  return (
    <div>
      <PageHeader
        title="Publications"
        description="Du manuscrit reçu à la copie remise à la Bibliothèque."
        action={
          gere ? (
            <LinkButton href={`${PAGE_PUBLICATIONS}/nouveau`}>
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              Enregistrer un manuscrit
            </LinkButton>
          ) : undefined
        }
      />

      <div className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 lg:grid-cols-2">
        <Formulaire onSubmit={chercher} className="flex flex-col gap-2 sm:flex-row sm:items-end lg:col-span-2" role="search">
          <div className="min-w-0 flex-1">
            <Field label="Titre" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                minLength={2}
                maxLength={100}
                value={recherche}
                onChange={(e) => {
                  setRecherche(e.target.value);
                  // La croix du champ vide aussi le filtre.
                  if (!e.target.value && filtres.q) filtrer("q", "");
                }}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={SECONDARY_BUTTON_CLASS}>
            Rechercher
          </button>
        </Formulaire>
        <Field label="Avancement" htmlFor="filtre-statut">
          <select
            id="filtre-statut"
            value={filtres.statut}
            onChange={(e) => filtrer("statut", e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="">Toutes les publications</option>
            {STATUTS_PUBLICATION.map((s) => (
              <option key={s} value={s}>
                {badgePublication(s).label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Type" htmlFor="filtre-type">
          <select
            id="filtre-type"
            value={filtres.type}
            onChange={(e) => filtrer("type", e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="">Tous les types</option>
            {TYPES_PUBLICATION.map((t) => (
              <option key={t} value={t}>
                {TYPE_PUBLICATION_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement des publications…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={Object.keys(params).length > 0 ? "Aucune publication ne correspond." : "Aucune publication enregistrée."}
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((p) => (
              <li key={p.id}>
                <Link
                  href={`${PAGE_PUBLICATIONS}/${p.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="line-clamp-2 break-words font-medium text-navy">{p.titre}</span>
                    <span className="mt-1 line-clamp-1 break-words text-sm text-navy/70">{p.auteurs.join(", ")}</span>
                    <span className="mt-1 block text-xs text-navy/60">
                      {natureDe(p)} ·{" "}
                      {p.datePublication ? `Parue le ${formatDate(p.datePublication)}` : `Reçue le ${formatDate(p.creeLe)}`}
                    </span>
                  </span>
                  <span className="shrink-0">
                    <StatusBadge {...badgePublication(p.statut)} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="publication(s)" />}
        </>
      )}
    </div>
  );
}
