"use client";

import Link from "next/link";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { LinkButton, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { BADGE_NEUTRE } from "@/components/diplomes/signataire";
import { useAuthStore } from "@/lib/auth";
import type { Laboratoire } from "@/lib/types/laboratoires";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_LABORATOIRES, gereLaboratoires, PAGE_LABORATOIRES, pageLaboratoire } from "./_lib/laboratoires";

/** Laboratoires que le compte peut voir — GET /laboratoires. */
export default function LaboratoiresPage() {
  const { accessToken, user } = useAuthStore();
  const gestion = gereLaboratoires(user?.roles);
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Laboratoire>(API_LABORATOIRES, {
    token: accessToken,
    limit: 20,
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader
        title="Laboratoires"
        description="Séances de travaux pratiques, consommables et matériel."
        action={gestion && <LinkButton href={`${PAGE_LABORATOIRES}/nouveau`}>Créer un laboratoire</LinkButton>}
      />
      {status === "loading" && <LoadingState label="Chargement des laboratoires…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={gestion ? "Aucun laboratoire enregistré." : "Aucun laboratoire ne vous est confié pour l'instant."}
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {data.map((l) => (
              <li key={l.id} className="min-w-0">
                <Link
                  href={pageLaboratoire(l.id)}
                  className="block h-full rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words font-medium text-navy">{l.libelle}</span>
                    {!l.actif && <StatusBadge label="Désactivé" className={BADGE_NEUTRE} />}
                  </span>
                  <span className="mt-1 block break-words text-sm text-navy/60">
                    {l.code} ·{" "}
                    {l.responsable
                      ? `Responsable : ${l.responsable.prenom} ${l.responsable.nom}`
                      : "Aucun responsable désigné"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="laboratoire(s)" />}
        </>
      )}
    </div>
  );
}
