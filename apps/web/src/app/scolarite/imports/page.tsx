"use client";

import { useState } from "react";
import Link from "next/link";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, LinkButton, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { ImportParcoursup } from "@/lib/types/imports-parcoursup";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { aImporter, IMPORT_BADGES, PAGE_IMPORTS, peutImporter, STATUTS_IMPORT } from "../_lib/imports";

function resume(i: ImportParcoursup): string {
  const parts = [
    i.bilan.IMPORTEE > 0 && `${i.bilan.IMPORTEE} importée(s)`,
    i.statut !== "ABANDONNE" && aImporter(i) > 0 && `${aImporter(i)} à importer`,
    i.bilan.REJETEE > 0 && `${i.bilan.REJETEE} refusée(s)`,
  ].filter(Boolean);
  return [`${i.nombreLignes} ligne(s)`, ...parts].join(", ");
}

/** Fichiers Parcoursup déposés — GET /imports-parcoursup (paginé), les plus récents d'abord. */
export default function ImportsParcoursupPage() {
  const { accessToken, user } = useAuthStore();
  const [statut, setStatut] = useState("");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ImportParcoursup>("/imports-parcoursup", {
    token: accessToken,
    limit: 20,
    params: statut ? { statut } : {},
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader
        title="Imports Parcoursup"
        description="Fichiers exportés de Parcoursup, contrôlés puis transformés en dossiers d'inscription."
        action={
          peutImporter(user?.roles ?? []) && <LinkButton href={`${PAGE_IMPORTS}/nouveau`}>Importer un fichier</LinkButton>
        }
      />
      <div className="mt-6 max-w-xs">
        <Field label="Statut" htmlFor="filtre-statut">
          <select
            id="filtre-statut"
            value={statut}
            onChange={(e) => {
              setStatut(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">Tous</option>
            {STATUTS_IMPORT.map((s) => (
              <option key={s} value={s}>
                {IMPORT_BADGES[s].label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement des imports…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={statut ? "Aucun import dans cet état." : "Aucun fichier n'a encore été importé."} />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((i) => (
              <li key={i.id}>
                <Link
                  href={`${PAGE_IMPORTS}/${i.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block break-all font-medium text-navy">{i.nomFichier}</span>
                    <span className="mt-1 block text-sm text-navy/70">{resume(i)}</span>
                    <span className="mt-1 block text-xs text-navy/60">
                      {i.annee} · Déposé le {formatDateTime(i.deposeLe)}
                    </span>
                  </span>
                  <span className="shrink-0">
                    <StatusBadge {...IMPORT_BADGES[i.statut]} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="import(s)" />}
        </>
      )}
    </div>
  );
}
