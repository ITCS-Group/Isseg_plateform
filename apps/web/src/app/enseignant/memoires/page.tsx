"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { MemoireSuivi } from "@/lib/types/memoires";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { badgeSuivi, PAGE_MEMOIRES_ENSEIGNANT } from "@/app/pedagogie/_lib/memoires";

/** Mémoires encadrés par le compte, ou dont il est membre du jury — GET /memoires/encadres. */
export default function MemoiresEncadresPage() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<MemoireSuivi>("/memoires/encadres", {
    token: accessToken,
    limit: 20,
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader title="Mémoires" description="Mémoires que vous encadrez, ou dont vous êtes membre du jury." />
      {status === "loading" && <LoadingState label="Chargement des mémoires…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Aucun mémoire ne vous est confié." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((m) => (
              <li key={m.id}>
                <Link
                  href={`${PAGE_MEMOIRES_ENSEIGNANT}/${m.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="break-words font-medium text-navy">{m.sujet}</p>
                    <p className="mt-1 break-words text-sm text-navy/60">
                      {m.etudiant.prenom} {m.etudiant.nom} · {m.filiere}
                    </p>
                    {m.encadrant && (
                      <p className="mt-1 break-words text-xs text-navy/60">
                        Encadrant : {m.encadrant.prenom} {m.encadrant.nom}
                        {m.statut === "PROGRAMME" && ` · Soutenance le ${formatDateTime(m.dateSoutenance)}`}
                      </p>
                    )}
                  </div>
                  <div className="flex-shrink-0">
                    {/* La liste ne dit pas qui est l'encadrant du compte : seule la fiche propose l'avis. */}
                    <StatusBadge {...badgeSuivi(m.statut, false, m.statut === "DEPOSE")} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="mémoire(s)" />}
        </>
      )}
    </div>
  );
}
