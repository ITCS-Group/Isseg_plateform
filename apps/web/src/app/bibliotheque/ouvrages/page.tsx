"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, Search, X } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import type { OuvrageResponseDto, StatutOuvrage } from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "../_lib/permissions";
import { STATUT_OUVRAGE_LABELS, STATUT_OUVRAGE_STYLES } from "../_lib/labels";
import { PageHeader } from "../_components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "../_components/FetchStates";
import { PaginationBar } from "../_components/PaginationBar";
import {
  INPUT_CLASS,
  LinkButton,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
} from "../_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

const STATUTS = Object.keys(STATUT_OUVRAGE_LABELS) as StatutOuvrage[];

interface Filters {
  q: string;
  statut: StatutOuvrage | "";
  section: { id: string; nom: string } | null;
}

/**
 * Catalogue des ouvrages — GET /ouvrages, paginé. Filtres exposés par
 * l'API : `q` (titre/auteur), `statut` et `sectionId`. Faute d'endpoint de
 * liste des sections, le filtre de section s'active en cliquant sur le nom
 * de section d'un ouvrage affiché.
 */
export default function OuvragesPage() {
  const { accessToken, user } = useAuthStore();
  const peutGerer = hasBibliothequeCapability(user?.roles ?? [], "ouvrages", "manage");

  const [draftQ, setDraftQ] = useState("");
  const [draftStatut, setDraftStatut] = useState<StatutOuvrage | "">("");
  const [filters, setFilters] = useState<Filters>({ q: "", statut: "", section: null });

  const params: Record<string, string> = {};
  if (filters.q) params.q = filters.q;
  if (filters.statut) params.statut = filters.statut;
  if (filters.section) params.sectionId = filters.section.id;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<OuvrageResponseDto>("/ouvrages", {
    token: accessToken,
    limit: 20,
    params,
    enabled: !!accessToken,
  });

  function applyFilters(next: Filters) {
    setFilters(next);
    setPage(1);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    applyFilters({ ...filters, q: draftQ.trim(), statut: draftStatut });
  }

  function resetFilters() {
    setDraftQ("");
    setDraftStatut("");
    applyFilters({ q: "", statut: "", section: null });
  }

  const hasFilters = !!(filters.q || filters.statut || filters.section);

  return (
    <div>
      <PageHeader
        title="Catalogue des ouvrages"
        description="Recherchez un ouvrage par titre ou par auteur."
        action={
          peutGerer ? (
            <LinkButton href="/bibliotheque/ouvrages/nouveau">
              <Plus size={16} strokeWidth={2} />
              Cataloguer un ouvrage
            </LinkButton>
          ) : undefined
        }
      />

      <Formulaire
        onSubmit={handleSubmit}
        className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 md:grid-cols-[1fr_auto_auto] md:items-end"
        role="search"
      >
        <div className="min-w-0">
          <label htmlFor="q" className="text-sm font-medium text-navy">
            Titre ou auteur
          </label>
          <input
            id="q"
            type="search"
            value={draftQ}
            onChange={(e) => setDraftQ(e.target.value)}
            placeholder="Ex. pédagogie, Durkheim…"
            className={INPUT_CLASS}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="statut" className="text-sm font-medium text-navy">
            Statut
          </label>
          <select
            id="statut"
            value={draftStatut}
            onChange={(e) => setDraftStatut(e.target.value as StatutOuvrage | "")}
            className={INPUT_CLASS}
          >
            <option value="">Tous les statuts</option>
            {STATUTS.map((s) => (
              <option key={s} value={s}>
                {STATUT_OUVRAGE_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button type="submit" className={`${PRIMARY_BUTTON_CLASS} flex-1 md:flex-none`}>
            <Search size={16} strokeWidth={2} />
            Rechercher
          </button>
          {hasFilters && (
            <button type="button" onClick={resetFilters} className={`${SECONDARY_BUTTON_CLASS} flex-1 md:flex-none`}>
              Effacer
            </button>
          )}
        </div>
      </Formulaire>

      {filters.section && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-navy/70">
          <span>Section :</span>
          <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-navy/5 px-3 py-1 text-navy">
            <span className="truncate">{filters.section.nom}</span>
            <button
              type="button"
              onClick={() => applyFilters({ ...filters, section: null })}
              aria-label="Retirer le filtre de section"
              className="flex-shrink-0 text-navy/50 hover:text-navy"
            >
              <X size={14} />
            </button>
          </span>
        </div>
      )}

      {status === "loading" && <LoadingState label="Chargement du catalogue…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data && data.length === 0 && (
        <EmptyState
          message={hasFilters ? "Aucun ouvrage ne correspond à votre recherche." : "Le catalogue est vide pour le moment."}
        />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((o) => (
              <li key={o.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/bibliotheque/ouvrages/${o.id}`} className="min-w-0 font-medium text-navy hover:underline">
                    {o.titre}
                  </Link>
                  <StatusBadge label={STATUT_OUVRAGE_LABELS[o.statut]} className={STATUT_OUVRAGE_STYLES[o.statut]} />
                </div>
                <p className="mt-1 truncate text-sm text-navy/60">{o.auteur}</p>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-navy/60">
                  <dt>Cote</dt>
                  <dd className="truncate text-navy">{o.cote}</dd>
                  <dt>Disponibles</dt>
                  <dd className="text-navy">
                    {o.exemplairesDisponibles} / {o.nombreExemplaires}
                  </dd>
                  <dt>Section</dt>
                  <dd className="min-w-0">
                    <button
                      type="button"
                      onClick={() => applyFilters({ ...filters, section: { id: o.sectionId, nom: o.sectionNom } })}
                      className="max-w-full truncate text-left text-navy underline decoration-navy/30"
                    >
                      {o.sectionNom}
                    </button>
                  </dd>
                </dl>
              </li>
            ))}
          </ul>

          {/* Tablette et desktop : tableau */}
          <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 text-navy/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Titre</th>
                  <th className="px-4 py-3 font-medium">Auteur</th>
                  <th className="px-4 py-3 font-medium">Cote</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Section</th>
                  <th className="px-4 py-3 font-medium">Disponibles</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody>
                {data.map((o) => (
                  <tr key={o.id} className="border-b border-navy/5 last:border-0 hover:bg-page">
                    <td className="max-w-xs px-4 py-3">
                      <Link href={`/bibliotheque/ouvrages/${o.id}`} className="font-medium text-navy hover:underline">
                        {o.titre}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-navy/70">{o.auteur}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-navy/70">{o.cote}</td>
                    <td className="hidden px-4 py-3 lg:table-cell">
                      <button
                        type="button"
                        onClick={() => applyFilters({ ...filters, section: { id: o.sectionId, nom: o.sectionNom } })}
                        className="text-left text-navy/70 underline decoration-navy/30 hover:text-navy"
                        title="Filtrer sur cette section"
                      >
                        {o.sectionNom}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-navy/70">
                      {o.exemplairesDisponibles} / {o.nombreExemplaires}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={STATUT_OUVRAGE_LABELS[o.statut]} className={STATUT_OUVRAGE_STYLES[o.statut]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="ouvrage(s)" />}
        </>
      )}
    </div>
  );
}
