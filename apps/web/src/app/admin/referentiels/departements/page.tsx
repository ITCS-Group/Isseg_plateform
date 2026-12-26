"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import type { DepartementResponseDto } from "@/lib/types/referentiels";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  INPUT_CLASS,
  LinkButton,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { LIST_PAGE_SIZE, REFERENTIELS_ROUTES, formatDateTime } from "../_lib/referentiels";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Liste des départements — GET /departements, paginé, filtre `q` (code ou nom). */
export default function DepartementsPage() {
  const { accessToken } = useAuthStore();
  const [draftQ, setDraftQ] = useState("");
  const [q, setQ] = useState("");

  const params: Record<string, string> = {};
  if (q) params.q = q;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<DepartementResponseDto>(
    "/departements",
    { token: accessToken, limit: LIST_PAGE_SIZE, params, enabled: !!accessToken },
  );

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setQ(draftQ.trim());
    setPage(1);
  }

  function resetFilters() {
    setDraftQ("");
    setQ("");
    setPage(1);
  }

  const base = REFERENTIELS_ROUTES.departements;

  return (
    <div>
      <PageHeader
        title="Départements"
        description="Recherchez un département par code ou par nom."
        action={
          <LinkButton href={`${base}/nouveau`}>
            <Plus size={16} strokeWidth={2} />
            Nouveau département
          </LinkButton>
        }
      />

      <Formulaire
        onSubmit={handleSubmit}
        role="search"
        className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 md:grid-cols-[1fr_auto] md:items-end"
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
            placeholder="Ex. SEDU, Didactique…"
            className={INPUT_CLASS}
          />
        </div>
        <div className="flex gap-2">
          <button type="submit" className={`${PRIMARY_BUTTON_CLASS} flex-1 md:flex-none`}>
            <Search size={16} strokeWidth={2} />
            Rechercher
          </button>
          {q && (
            <button type="button" onClick={resetFilters} className={`${SECONDARY_BUTTON_CLASS} flex-1 md:flex-none`}>
              Effacer
            </button>
          )}
        </div>
      </Formulaire>

      {status === "loading" && <LoadingState label="Chargement des départements…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data && data.length === 0 && (
        <EmptyState
          message={q ? "Aucun département ne correspond à votre recherche." : "Aucun département n'est encore enregistré."}
        />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((d) => (
              <li key={d.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                <Link href={`${base}/${d.id}`} className="block min-w-0">
                  <span className="font-mono text-sm font-medium text-navy">{d.code}</span>
                  <span className="mt-0.5 block truncate text-sm text-navy">{d.nom}</span>
                  <span className="mt-1 block line-clamp-2 text-xs text-navy/60">{d.description}</span>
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
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Description</th>
                  <th className="px-4 py-3 font-medium">Mis à jour le</th>
                </tr>
              </thead>
              <tbody>
                {data.map((d) => (
                  <tr key={d.id} className="border-b border-navy/5 last:border-0 hover:bg-page">
                    <td className="whitespace-nowrap px-4 py-3">
                      <Link href={`${base}/${d.id}`} className="font-mono font-medium text-navy hover:underline">
                        {d.code}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-navy">{d.nom}</td>
                    <td className="hidden max-w-md px-4 py-3 text-navy/70 lg:table-cell">
                      <span className="line-clamp-2">{d.description}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-navy/70">{formatDateTime(d.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="département(s)" />}
        </>
      )}
    </div>
  );
}
