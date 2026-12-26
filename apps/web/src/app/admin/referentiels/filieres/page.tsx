"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import type { FiliereResponseDto } from "@/lib/types/referentiels";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  INPUT_CLASS,
  LinkButton,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import type { PickerOption } from "../_components/EntityPicker";
import { DepartementPicker } from "../_components/Pickers";
import { LIST_PAGE_SIZE, REFERENTIELS_ROUTES } from "../_lib/referentiels";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface Filters {
  q: string;
  departement: PickerOption | null;
}

/**
 * Liste des filières — GET /filieres, paginé. Filtres exposés par l'API :
 * `q` (code ou nom) et `departementId` (sélecteur paginé de départements).
 */
export default function FilieresPage() {
  const { accessToken } = useAuthStore();
  const [draftQ, setDraftQ] = useState("");
  const [draftDepartement, setDraftDepartement] = useState<PickerOption | null>(null);
  const [filters, setFilters] = useState<Filters>({ q: "", departement: null });

  const params: Record<string, string> = {};
  if (filters.q) params.q = filters.q;
  if (filters.departement) params.departementId = filters.departement.id;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<FiliereResponseDto>("/filieres", {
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
    applyFilters({ q: draftQ.trim(), departement: draftDepartement });
  }

  function resetFilters() {
    setDraftQ("");
    setDraftDepartement(null);
    applyFilters({ q: "", departement: null });
  }

  const hasFilters = !!(filters.q || filters.departement);
  const base = REFERENTIELS_ROUTES.filieres;

  return (
    <div>
      <PageHeader
        title="Filières"
        description="Recherchez une filière par code ou par nom, ou par département de rattachement."
        action={
          <LinkButton href={`${base}/nouveau`}>
            <Plus size={16} strokeWidth={2} />
            Nouvelle filière
          </LinkButton>
        }
      />

      <Formulaire
        onSubmit={handleSubmit}
        role="search"
        className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 md:grid-cols-2 xl:grid-cols-[1fr_1fr_auto] xl:items-end"
      >
        <div className="min-w-0">
          <label htmlFor="q" className="text-sm font-medium text-navy">
            Code ou nom
          </label>
          <input
            id="q"
            type="search"
            maxLength={100}
            value={draftQ}
            onChange={(e) => setDraftQ(e.target.value)}
            placeholder="Ex. SEDU-LIC, Licence…"
            className={INPUT_CLASS}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="filtre-departement" className="text-sm font-medium text-navy">
            Département
          </label>
          <DepartementPicker
            id="filtre-departement"
            value={draftDepartement}
            onChange={setDraftDepartement}
            emptyLabel="Tous les départements"
            allowClear
          />
        </div>
        <div className="flex gap-2 md:col-span-2 xl:col-span-1">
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

      {status === "loading" && <LoadingState label="Chargement des filières…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data && data.length === 0 && (
        <EmptyState
          message={hasFilters ? "Aucune filière ne correspond à votre recherche." : "Aucune filière n'est encore enregistrée."}
        />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((f) => (
              <li key={f.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                <Link href={`${base}/${f.id}`} className="block min-w-0">
                  <span className="font-mono text-sm font-medium text-navy">{f.code}</span>
                  <span className="mt-0.5 block truncate text-sm text-navy">{f.nom}</span>
                  <span className="mt-1 block truncate text-xs text-navy/60">
                    {f.departement ? `${f.departement.code} — ${f.departement.nom}` : "Sans département"}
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
                  <th className="px-4 py-3 font-medium">Nom</th>
                  <th className="px-4 py-3 font-medium">Département</th>
                </tr>
              </thead>
              <tbody>
                {data.map((f) => (
                  <tr key={f.id} className="border-b border-navy/5 last:border-0 hover:bg-page">
                    <td className="whitespace-nowrap px-4 py-3">
                      <Link href={`${base}/${f.id}`} className="font-mono font-medium text-navy hover:underline">
                        {f.code}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-navy">{f.nom}</td>
                    <td className="px-4 py-3 text-navy/70">
                      {f.departement ? (
                        <span title={f.departement.nom}>
                          <span className="font-mono">{f.departement.code}</span>
                          <span className="hidden lg:inline"> — {f.departement.nom}</span>
                        </span>
                      ) : (
                        <span className="text-navy/40">Sans département</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="filière(s)" />}
        </>
      )}
    </div>
  );
}
