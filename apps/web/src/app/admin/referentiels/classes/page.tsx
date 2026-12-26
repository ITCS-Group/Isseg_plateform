"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import type { ClasseResponseDto } from "@/lib/types/referentiels";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  INPUT_CLASS,
  LinkButton,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
} from "@/app/bibliotheque/_components/ui";
import type { PickerOption } from "../_components/EntityPicker";
import { FilierePicker } from "../_components/Pickers";
import { LIST_PAGE_SIZE, NIVEAUX_SUGGERES, REFERENTIELS_ROUTES } from "../_lib/referentiels";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface Filters {
  q: string;
  niveau: string;
  filiere: PickerOption | null;
}

const EMPTY_FILTERS: Filters = { q: "", niveau: "", filiere: null };

/**
 * Liste des classes — GET /classes, paginé. Filtres exposés par l'API :
 * `q` (code ou libellé), `niveau` (correspondance exacte) et `filiereId`
 * (sélecteur paginé de filières).
 */
export default function ClassesPage() {
  const { accessToken } = useAuthStore();
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);

  const params: Record<string, string> = {};
  if (filters.q) params.q = filters.q;
  if (filters.niveau) params.niveau = filters.niveau;
  if (filters.filiere) params.filiereId = filters.filiere.id;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ClasseResponseDto>("/classes", {
    token: accessToken,
    limit: LIST_PAGE_SIZE,
    params,
    enabled: !!accessToken,
  });

  function applyFilters(next: Filters) {
    setFilters(next);
    setPage(1);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    applyFilters({ ...draft, q: draft.q.trim(), niveau: draft.niveau.trim() });
  }

  function resetFilters() {
    setDraft(EMPTY_FILTERS);
    applyFilters(EMPTY_FILTERS);
  }

  const hasFilters = !!(filters.q || filters.niveau || filters.filiere);
  const base = REFERENTIELS_ROUTES.classes;

  return (
    <div>
      <PageHeader
        title="Classes"
        description="Recherchez une classe par code ou libellé, par niveau ou par filière."
        action={
          <LinkButton href={`${base}/nouveau`}>
            <Plus size={16} strokeWidth={2} />
            Nouvelle classe
          </LinkButton>
        }
      />

      <Formulaire
        onSubmit={handleSubmit}
        role="search"
        className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 md:grid-cols-2 xl:grid-cols-[1fr_auto_1fr_auto] xl:items-end"
      >
        <div className="min-w-0">
          <label htmlFor="q" className="text-sm font-medium text-navy">
            Code ou libellé
          </label>
          <input
            id="q"
            type="search"
            maxLength={100}
            value={draft.q}
            onChange={(e) => setDraft({ ...draft, q: e.target.value })}
            placeholder="Ex. SEDU-L3-A…"
            className={INPUT_CLASS}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="niveau" className="text-sm font-medium text-navy">
            Niveau
          </label>
          <input
            id="niveau"
            maxLength={20}
            list="filtre-niveaux"
            value={draft.niveau}
            onChange={(e) => setDraft({ ...draft, niveau: e.target.value })}
            placeholder="Tous"
            autoComplete="off"
            className={`${INPUT_CLASS} xl:w-32`}
          />
          <datalist id="filtre-niveaux">
            {NIVEAUX_SUGGERES.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>
        <div className="min-w-0">
          <label htmlFor="filtre-filiere" className="text-sm font-medium text-navy">
            Filière
          </label>
          <FilierePicker
            id="filtre-filiere"
            value={draft.filiere}
            onChange={(filiere) => setDraft({ ...draft, filiere })}
            emptyLabel="Toutes les filières"
            allowClear
          />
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

      {status === "loading" && <LoadingState label="Chargement des classes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data && data.length === 0 && (
        <EmptyState
          message={hasFilters ? "Aucune classe ne correspond à votre recherche." : "Aucune classe n'est encore enregistrée."}
        />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((c) => (
              <li key={c.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                <Link href={`${base}/${c.id}`} className="block min-w-0">
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate font-mono text-sm font-medium text-navy">{c.codeClasse}</span>
                    <StatusBadge label={c.niveau} className="bg-navy/5 text-navy" />
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-navy">{c.libelle}</span>
                  <span className="mt-1 block truncate text-xs text-navy/60">
                    {c.filiere.code} — {c.filiere.nom}
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          {/* Tablette et desktop : tableau */}
          <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 text-navy/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Code</th>
                  <th className="px-4 py-3 font-medium">Libellé</th>
                  <th className="px-4 py-3 font-medium">Niveau</th>
                  <th className="px-4 py-3 font-medium">Filière</th>
                </tr>
              </thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id} className="border-b border-navy/5 last:border-0 hover:bg-page">
                    <td className="whitespace-nowrap px-4 py-3">
                      <Link href={`${base}/${c.id}`} className="font-mono font-medium text-navy hover:underline">
                        {c.codeClasse}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-navy">{c.libelle}</td>
                    <td className="px-4 py-3">
                      <StatusBadge label={c.niveau} className="bg-navy/5 text-navy" />
                    </td>
                    <td className="px-4 py-3 text-navy/70">
                      <span title={c.filiere.nom}>
                        <span className="font-mono">{c.filiere.code}</span>
                        <span className="hidden lg:inline"> — {c.filiere.nom}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="classe(s)" />}
        </>
      )}
    </div>
  );
}
