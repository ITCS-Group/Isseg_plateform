"use client";

import { useState } from "react";
import Link from "next/link";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, LinkButton, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { RequeteResponseDto } from "@/lib/types/support-it";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import {
  API_REQUETES,
  badgeRequete,
  NATURE_LABELS,
  PAGE_ASSISTANCE,
  STATUTS,
  voitCellesDesAutres,
} from "./_lib/assistance";

/**
 * Requêtes informatiques — GET /requetes (paginé) : celles du compte, ou celles qu'il traite.
 * Qui traite celles des autres choisit entre les deux : une requête qu'il a envoyée à un
 * autre sous-service n'est pas dans sa liste de travail.
 */
export default function AssistancePage() {
  const { accessToken, user } = useAuthStore();
  const traite = voitCellesDesAutres(user?.roles ?? []);
  const [miennes, setMiennes] = useState(false);
  const autres = traite && !miennes;
  const [statut, setStatut] = useState("");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<RequeteResponseDto>(API_REQUETES, {
    token: accessToken,
    limit: 20,
    params: { ...(statut && { statut }), ...(traite && miennes && { mesRequetes: "true" }) },
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader
        title={autres ? "Requêtes informatiques" : "Mes requêtes"}
        description={
          autres
            ? "Les requêtes que votre rôle vous donne à suivre."
            : "Suivez l'aide que vous avez demandée au service informatique."
        }
        action={<LinkButton href={`${PAGE_ASSISTANCE}/nouveau`}>Demander de l&rsquo;aide</LinkButton>}
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <div className={traite ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : "sm:max-w-xs"}>
          {traite && (
            <Field label="Afficher" htmlFor="filtre-origine">
              <select
                id="filtre-origine"
                value={miennes ? "miennes" : "suivies"}
                onChange={(e) => {
                  setMiennes(e.target.value === "miennes");
                  setPage(1);
                }}
                className={INPUT_CLASS}
              >
                <option value="suivies">Les requêtes à suivre</option>
                <option value="miennes">Celles que j&rsquo;ai envoyées</option>
              </select>
            </Field>
          )}
          <Field label="Avancement" htmlFor="filtre-statut">
            <select
              id="filtre-statut"
              value={statut}
              onChange={(e) => {
                setStatut(e.target.value);
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="">Toutes les requêtes</option>
              {STATUTS.map((s) => (
                <option key={s} value={s}>
                  {badgeRequete(s).label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des requêtes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            statut
              ? "Aucune requête ne correspond."
              : autres
                ? "Aucune requête pour le moment."
                : "Vous n'avez rien demandé pour le moment."
          }
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((r) => (
              <li key={r.id}>
                <Link
                  href={`${PAGE_ASSISTANCE}/${r.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="line-clamp-2 break-words font-medium text-navy">{r.description}</span>
                    <span className="mt-1 block break-words text-xs text-navy/60">
                      {NATURE_LABELS[r.nature]} · Envoyée le {formatDate(r.dateOuverture)}
                      {autres && ` par ${r.demandeurPrenom} ${r.demandeurNom}`}
                    </span>
                  </span>
                  <span className="shrink-0">
                    <StatusBadge {...badgeRequete(r.statut)} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="requête(s)" />}
        </>
      )}
    </div>
  );
}
