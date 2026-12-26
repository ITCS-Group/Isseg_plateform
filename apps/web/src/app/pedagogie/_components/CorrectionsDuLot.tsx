"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { CorrectionNotes } from "@/lib/types/corrections-notes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { LinkButton, StatusBadge } from "@/app/bibliotheque/_components/ui";
import {
  badgeCorrection,
  lienCorrection,
  lienDemandeCorrection,
  ROLES_DEMANDE_CORRECTION,
} from "../_lib/corrections";

/** Corrections d'un lot publié, les plus récentes d'abord — GET /corrections-notes?lotId=. */
export function CorrectionsDuLot({ lotId, enseignant }: { lotId: string; enseignant: boolean }) {
  const { user, accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<CorrectionNotes>("/corrections-notes", {
    token: accessToken,
    limit: 10,
    params: { lotId },
    enabled: !!accessToken,
  });
  const demande = enseignant || ROLES_DEMANDE_CORRECTION.some((r) => user?.roles.includes(r));

  return (
    <section
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-corrections"
    >
      <h2 id="titre-corrections" className="text-base font-semibold text-navy">
        Corrections
      </h2>
      <p className="mt-1 text-sm text-navy/60">
        Une note publiée ne change que par une demande motivée, approuvée par le directeur général.
      </p>
      {status === "loading" && <LoadingState label="Chargement des corrections…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <p className="mt-3 text-sm text-navy/60">Aucune correction demandée.</p>
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-3 divide-y divide-navy/10">
            {data.map((c) => (
              <li
                key={c.id}
                className="flex flex-col items-start gap-1 py-3 sm:flex-row sm:justify-between sm:gap-6"
              >
                <div className="min-w-0">
                  <Link
                    href={lienCorrection(c.id, enseignant)}
                    className="text-sm font-medium text-navy underline-offset-2 hover:underline"
                  >
                    {c.lignes.length} note(s), demande du {formatDate(c.createdAt)}
                  </Link>
                  <p className="break-words text-xs text-navy/60">
                    Par {c.demandeurPrenom} {c.demandeurNom}
                  </p>
                </div>
                <StatusBadge {...badgeCorrection(c.statut)} />
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && (
            <PaginationBar meta={meta} onPageChange={setPage} itemLabel="correction(s)" />
          )}
        </>
      )}
      {demande && (
        <div className="mt-4">
          <LinkButton href={lienDemandeCorrection(lotId, enseignant)}>Demander une correction</LinkButton>
        </div>
      )}
    </section>
  );
}
