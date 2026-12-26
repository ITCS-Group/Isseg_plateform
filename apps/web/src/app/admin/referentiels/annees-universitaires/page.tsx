"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import type { AnneeUniversitaireResponseDto, ListAnneeUniversitaireQuery } from "@/lib/types/referentiels";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  INPUT_CLASS,
  LinkButton,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { AnneeActiveBadge } from "../_components/AnneeActiveBadge";
import { LIST_PAGE_SIZE, REFERENTIELS_ROUTES, formatDate } from "../_lib/referentiels";
import { Formulaire } from "@/components/formulaire/Formulaire";

type EtatFiltre = "" | NonNullable<ListAnneeUniversitaireQuery["estActive"]>;

/**
 * Liste des années universitaires — GET /annees-universitaires, paginé (plus
 * récente d'abord). Filtre exposé par l'API : `estActive`.
 */
export default function AnneesUniversitairesPage() {
  const { accessToken } = useAuthStore();
  const [draftEtat, setDraftEtat] = useState<EtatFiltre>("");
  const [etat, setEtat] = useState<EtatFiltre>("");

  const params: Record<string, string> = {};
  if (etat) params.estActive = etat;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<AnneeUniversitaireResponseDto>(
    "/annees-universitaires",
    { token: accessToken, limit: LIST_PAGE_SIZE, params, enabled: !!accessToken },
  );

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setEtat(draftEtat);
    setPage(1);
  }

  function resetFilters() {
    setDraftEtat("");
    setEtat("");
    setPage(1);
  }

  const base = REFERENTIELS_ROUTES.annees;

  return (
    <div>
      <PageHeader
        title="Années universitaires"
        description="Une seule année est active à la fois ; l'activation se fait depuis la fiche de l'année."
        action={
          <LinkButton href={`${base}/nouveau`}>
            <Plus size={16} strokeWidth={2} />
            Nouvelle année
          </LinkButton>
        }
      />

      <Formulaire
        onSubmit={handleSubmit}
        role="search"
        className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 md:grid-cols-[1fr_auto] md:items-end"
      >
        <div className="min-w-0">
          <label htmlFor="estActive" className="text-sm font-medium text-navy">
            État
          </label>
          <select
            id="estActive"
            value={draftEtat}
            onChange={(e) => setDraftEtat(e.target.value as EtatFiltre)}
            className={INPUT_CLASS}
          >
            <option value="">Toutes les années</option>
            <option value="true">Année active</option>
            <option value="false">Années inactives</option>
          </select>
        </div>
        <div className="flex gap-2">
          <button type="submit" className={`${PRIMARY_BUTTON_CLASS} flex-1 md:flex-none`}>
            <Search size={16} strokeWidth={2} />
            Filtrer
          </button>
          {etat && (
            <button type="button" onClick={resetFilters} className={`${SECONDARY_BUTTON_CLASS} flex-1 md:flex-none`}>
              Effacer
            </button>
          )}
        </div>
      </Formulaire>

      {status === "loading" && <LoadingState label="Chargement des années universitaires…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data && data.length === 0 && (
        <EmptyState
          message={
            etat === "true"
              ? "Aucune année universitaire n'est active actuellement."
              : etat
                ? "Aucune année universitaire ne correspond à ce filtre."
                : "Aucune année universitaire n'est encore enregistrée."
          }
        />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((a) => (
              <li key={a.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                <Link href={`${base}/${a.id}`} className="block min-w-0">
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate font-medium text-navy">{a.libelle}</span>
                    <AnneeActiveBadge estActive={a.estActive} />
                  </span>
                  <span className="mt-1 block text-xs text-navy/60">
                    Du {formatDate(a.dateDebut)} au {formatDate(a.dateFin)}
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
                  <th className="px-4 py-3 font-medium">Libellé</th>
                  <th className="px-4 py-3 font-medium">Début</th>
                  <th className="px-4 py-3 font-medium">Fin</th>
                  <th className="px-4 py-3 font-medium">État</th>
                </tr>
              </thead>
              <tbody>
                {data.map((a) => (
                  <tr key={a.id} className="border-b border-navy/5 last:border-0 hover:bg-page">
                    <td className="whitespace-nowrap px-4 py-3">
                      <Link href={`${base}/${a.id}`} className="font-medium text-navy hover:underline">
                        {a.libelle}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-navy/70">{formatDate(a.dateDebut)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-navy/70">{formatDate(a.dateFin)}</td>
                    <td className="px-4 py-3">
                      <AnneeActiveBadge estActive={a.estActive} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="année(s)" />}
        </>
      )}
    </div>
  );
}
