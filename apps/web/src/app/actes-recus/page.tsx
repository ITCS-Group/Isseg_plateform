"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { ActeRecu } from "@/lib/types/diffusions";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { BADGE_ANNULE } from "@/app/courrier/_components/CourriersTable";
import { libelleRubrique } from "@/app/courrier/_lib/courriers";
import { BADGE_A_FAIRE, BADGE_FAVORABLE } from "@/components/diplomes/signataire";

/** Actes de la Direction générale diffusés au compte — GET /actes-recus, une ligne par réception. */
export default function ActesRecusPage() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ActeRecu>("/actes-recus", {
    token: accessToken,
    limit: 20,
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader title="Actes reçus" description="Notes de service, circulaires et autres actes de la Direction générale." />
      {status === "loading" && <LoadingState label="Chargement des actes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Aucun acte ne vous a été adressé." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map(({ notificationId, recuLe, accuseLe, acte }) => (
              <li key={notificationId}>
                <Link
                  href={`/actes-recus/${acte.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="break-words font-medium text-navy">{acte.objet}</p>
                    <p className="mt-1 text-xs text-navy/60">
                      {acte.numero} · {libelleRubrique(acte.rubrique)} · Reçu le {formatDate(recuLe)}
                    </p>
                  </div>
                  <div className="flex flex-shrink-0 flex-wrap gap-2">
                    {acte.statut === "ANNULE" && <StatusBadge {...BADGE_ANNULE} />}
                    <StatusBadge
                      {...(accuseLe
                        ? { label: "Accusé envoyé", className: BADGE_FAVORABLE }
                        : { label: "Accusé attendu", className: BADGE_A_FAIRE })}
                    />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="acte(s)" />}
        </>
      )}
    </div>
  );
}
