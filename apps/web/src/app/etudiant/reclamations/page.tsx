"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { ReclamationNotes } from "@/lib/types/notes-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { RECLAMATION_BADGES, SESSION_LABELS } from "../_lib/notes";

/** Réclamations de l'étudiant connecté — GET /reclamations-notes/miennes. */
export default function ReclamationsPage() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ReclamationNotes>(
    "/reclamations-notes/miennes",
    { token: accessToken, limit: 20, enabled: !!accessToken },
  );

  return (
    <div>
      <PageHeader
        title="Réclamations"
        description="Une réclamation se dépose depuis la page « Notes publiées », sur le cours concerné."
      />
      {status === "loading" && <LoadingState label="Chargement de vos réclamations…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Vous n'avez déposé aucune réclamation." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/etudiant/reclamations/${r.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-navy">{r.coursTitre}</p>
                    <p className="truncate text-sm text-navy/60">
                      {r.coursCode} · {SESSION_LABELS[r.session]} · {r.anneeLibelle}
                    </p>
                    <p className="mt-1 text-xs text-navy/60">Déposée le {formatDateTime(r.deposeeLe)}</p>
                  </div>
                  <div className="flex-shrink-0">
                    <StatusBadge {...RECLAMATION_BADGES[r.statut]} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="réclamation(s)" />}
        </>
      )}
    </div>
  );
}
