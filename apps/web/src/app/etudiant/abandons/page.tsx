"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { Abandon } from "@/lib/types/abandons";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { ABANDON_BADGES, PAGE_ABANDONS_ETUDIANT } from "@/components/reprises/reprises";

/** Abandons constatés pour l'étudiant connecté — GET /abandons/miens. */
export default function MesAbandonsPage() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Abandon>("/abandons/miens", {
    token: accessToken,
    limit: 10,
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader
        title="Reprise de cours"
        description="Si la Scolarité a constaté un abandon, demandez ici à reprendre vos études."
      />
      {status === "loading" && <LoadingState label="Chargement…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && !data?.length && <EmptyState message="Aucun abandon n'a été constaté pour vous." />}
      {status === "ready" && !!data?.length && (
        <>
          <ul className="mt-6 space-y-3">
            {data.map((a) => (
              <li key={a.id}>
                <Link
                  href={`${PAGE_ABANDONS_ETUDIANT}/${a.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block break-words font-medium text-navy">Année {a.annee.libelle}</span>
                    <span className="mt-1 block text-sm text-navy/60">
                      Abandon constaté le {formatDate(a.dateConstat)}
                      {a.repriseDemandable && ". Vous pouvez demander la reprise."}
                    </span>
                  </span>
                  <span className="flex-shrink-0">
                    <StatusBadge {...ABANDON_BADGES[a.statut]} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="abandon(s)" />}
        </>
      )}
    </div>
  );
}
