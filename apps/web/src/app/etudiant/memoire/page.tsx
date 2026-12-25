"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { Memoire } from "@/lib/types/memoires";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { LinkButton, SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { badgeMemoire, estEnCours } from "../_lib/memoire";

/** Mémoires de l'étudiant connecté — GET /memoires/moi, le plus récent d'abord. */
export default function MemoiresPage() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, page, setPage, refetch } = usePaginatedFetch<Memoire>("/memoires/moi", {
    token: accessToken,
    limit: 10,
    enabled: !!accessToken,
  });
  // Un seul mémoire en cours à la fois : c'est forcément le plus récent, en première page.
  const peutProposer = status === "ready" && page === 1 && !!data && !data.some(estEnCours);

  return (
    <div>
      <PageHeader
        title="Mémoire de fin d'études"
        description="Du choix du sujet à la soutenance."
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href="/etudiant/memoire/sujets" className={SECONDARY_BUTTON_CLASS}>
              Sujets déjà pris
            </Link>
            {peutProposer && <LinkButton href="/etudiant/memoire/nouveau">Proposer un sujet</LinkButton>}
          </div>
        }
      />
      {status === "loading" && <LoadingState label="Chargement de votre mémoire…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message="Vous n'avez pas encore proposé de sujet. Consultez d'abord les sujets déjà pris." />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-6 space-y-3">
            {data.map((m) => (
              <li key={m.id}>
                <Link
                  href={`/etudiant/memoire/${m.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="break-words font-medium text-navy">{m.sujet}</p>
                    <p className="mt-1 text-sm text-navy/60">
                      {m.annee}
                      {m.encadrant && ` · Encadrant : ${m.encadrant.prenom} ${m.encadrant.nom}`}
                    </p>
                    <p className="mt-1 text-xs text-navy/60">
                      {m.statut === "PROGRAMME"
                        ? `Soutenance le ${formatDateTime(m.dateSoutenance)}`
                        : `Proposé le ${formatDateTime(m.creeLe)}`}
                    </p>
                  </div>
                  <div className="flex-shrink-0">
                    <StatusBadge {...badgeMemoire(m)} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && (
            <PaginationBar meta={meta} onPageChange={setPage} itemLabel="mémoire(s)" />
          )}
        </>
      )}
    </div>
  );
}
