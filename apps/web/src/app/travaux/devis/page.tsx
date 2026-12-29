"use client";

import Link from "next/link";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { formatMontant } from "@/app/finance/_lib/engagements";
import { useAuthStore } from "@/lib/auth";
import type { DevisAValider } from "@/lib/types/travaux";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_TRAVAUX, BADGE_URGENT, lieuTravaux, PAGE_TRAVAUX, valideDevis } from "../_lib/travaux";

/** Devis qui attendent une décision, du plus ancien au plus récent — GET /demandes-travaux/devis-a-valider. */
export default function DevisAValiderPage() {
  const { accessToken, user } = useAuthStore();
  const valide = valideDevis(user?.roles ?? []);
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<DevisAValider>(
    `${API_TRAVAUX}/devis-a-valider`,
    { token: accessToken, limit: 20, enabled: !!accessToken && valide },
  );

  if (!valide) {
    return (
      <div>
        <PageHeader title="Devis à valider" />
        <EmptyState message="La validation des devis relève de la DAF." />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Devis à valider" description="Du plus ancien au plus récent. Ouvrez un devis pour décider." />
      {status === "loading" && <LoadingState label="Chargement des devis…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Aucun devis n'attend votre décision." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-6 space-y-3">
            {data.map((v) => (
              <li key={v.id}>
                <Link
                  href={`${PAGE_TRAVAUX}/${v.demande.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="line-clamp-2 break-words font-medium text-navy">{v.demande.description}</span>
                    <span className="mt-1 block break-words text-sm text-navy/70">{lieuTravaux(v.demande)}</span>
                    <span className="mt-1 block text-xs text-navy/60">
                      Devis n° {v.rang} établi le {formatDate(v.soumisLe)} par {v.etabliPar.prenom} {v.etabliPar.nom}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap items-center gap-2">
                    {v.demande.urgent && <StatusBadge {...BADGE_URGENT} />}
                    <span className="text-sm font-semibold tabular-nums text-navy">
                      {formatMontant(v.montantTotal)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="devis" />}
        </>
      )}
    </div>
  );
}
