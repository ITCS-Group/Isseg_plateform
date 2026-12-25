"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { Signalement } from "@/lib/types/signalements";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { LinkButton, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { SIGNALEMENT_BADGES, titreSignalement } from "../_lib/signalements";

/** Signalements de l'étudiant connecté — GET /signalements-scolarite/mes-signalements. */
export default function SignalementsPage() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Signalement>(
    "/signalements-scolarite/mes-signalements",
    { token: accessToken, limit: 10, enabled: !!accessToken },
  );

  return (
    <div>
      <PageHeader
        title="Signalements"
        description="Une erreur dans votre état civil ou un problème de bourse, à porter à la connaissance de la Scolarité."
        action={<LinkButton href="/etudiant/signalements/nouveau">Faire un signalement</LinkButton>}
      />
      {status === "loading" && <LoadingState label="Chargement de vos signalements…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Vous n'avez aucun signalement." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-6 space-y-3">
            {data.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/etudiant/signalements/${s.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="break-words font-medium text-navy">{titreSignalement(s)}</p>
                    <p className="mt-1 text-xs text-navy/60">
                      {s.parEtudiant ? "Déposé" : "Ouvert par la Scolarité"} le {formatDateTime(s.createdAt)}
                    </p>
                  </div>
                  <div className="flex-shrink-0">
                    <StatusBadge {...SIGNALEMENT_BADGES[s.statut]} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && (
            <PaginationBar meta={meta} onPageChange={setPage} itemLabel="signalement(s)" />
          )}
        </>
      )}
    </div>
  );
}
