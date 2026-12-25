"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { Conge } from "@/lib/types/conges-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { CONGE_BADGES, libelleMotif, periodeConge } from "../_lib/conges";

/** Congés académiques de l'étudiant connecté, en lecture seule — GET /conges-academiques/miens. */
export default function CongesPage() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Conge>("/conges-academiques/miens", {
    token: accessToken,
    limit: 10,
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader
        title="Congés académiques"
        description="La demande se fait auprès de la Scolarité, avec vos justificatifs. Suivez ici son avancement."
      />
      {status === "loading" && <LoadingState label="Chargement de vos congés…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message="Aucune demande de congé n'a été soumise pour vous." />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-6 space-y-3">
            {data.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/etudiant/conges/${c.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="break-words font-medium text-navy">{libelleMotif(c.motif)}</p>
                    <p className="mt-1 text-sm text-navy/60">{periodeConge(c)}</p>
                    <p className="mt-1 text-xs text-navy/60">Demande du {formatDateTime(c.soumisLe ?? c.createdAt)}</p>
                  </div>
                  <div className="flex-shrink-0">
                    <StatusBadge {...CONGE_BADGES[c.statut]} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && (
            <PaginationBar meta={meta} onPageChange={setPage} itemLabel="demande(s)" />
          )}
        </>
      )}
    </div>
  );
}
