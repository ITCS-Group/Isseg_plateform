"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, LinkButton, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { GroupeElectrogene } from "@/lib/types/energie";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { Niveau } from "../_components/Niveau";
import { API_GROUPES, badgeGroupe, gereGroupes, PAGE_GROUPES } from "../_lib/energie";

/** Groupes électrogènes et leur carburant — GET /groupes-electrogenes (paginé). */
export default function GroupesElectrogenesPage() {
  const { accessToken, user } = useAuthStore();
  const [actif, setActif] = useState("true");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<GroupeElectrogene>(API_GROUPES, {
    token: accessToken,
    limit: 20,
    params: (actif ? { actif } : {}) as Record<string, string>,
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader
        title="Groupes électrogènes"
        description="Carburant restant dans chaque groupe, d'après le dernier relevé."
        action={
          gereGroupes(user?.roles ?? []) ? (
            <LinkButton href={`${PAGE_GROUPES}/nouveau`}>
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              Nouveau groupe
            </LinkButton>
          ) : undefined
        }
      />
      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 sm:max-w-xs">
        <Field label="Afficher" htmlFor="filtre-actif">
          <select
            id="filtre-actif"
            value={actif}
            onChange={(e) => {
              setActif(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="true">En service</option>
            <option value="false">Hors service</option>
            <option value="">Tous</option>
          </select>
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement des groupes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={actif === "false" ? "Aucun groupe hors service." : "Aucun groupe électrogène enregistré."} />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 grid grid-cols-1 gap-3 xl:grid-cols-2">
            {data.map((g) => (
              <li key={g.id} className="min-w-0">
                <Link
                  href={`${PAGE_GROUPES}/${g.id}`}
                  className="block h-full rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30"
                >
                  <span className="flex flex-wrap items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block break-words font-medium text-navy">{g.libelle}</span>
                      <span className="block break-words text-xs text-navy/60">
                        {g.code}
                        {g.local && ` · ${g.local.libelle}, ${g.local.batiment}`}
                      </span>
                    </span>
                    <StatusBadge {...badgeGroupe(g)} />
                  </span>
                  <span className="mt-3 block">
                    <Niveau groupe={g} />
                  </span>
                  {g.dernierReleveLe && (
                    <span className="mt-2 block text-xs text-navy/60">Relevé du {formatDateTime(g.dernierReleveLe)}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="groupe(s)" />}
        </>
      )}
    </div>
  );
}
