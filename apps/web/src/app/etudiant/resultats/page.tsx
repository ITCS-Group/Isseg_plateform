"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { ReclamationNotesDetail, ResultatCoursPublie } from "@/lib/types/notes-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { NotesEpreuves } from "../_components/NotesEpreuves";
import { ReclamationSection } from "../_components/ReclamationSection";
import { SESSION_LABELS } from "../_lib/notes";

/**
 * Notes publiées par le Grand Conseil — GET /resultats. La première lecture
 * d'un cours date la preuve de communication : ne pas appeler cette route
 * depuis un autre écran.
 */
export default function ResultatsPage() {
  const { accessToken } = useAuthStore();
  /** Cours dont le formulaire de réclamation est ouvert, un seul à la fois. */
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [deposee, setDeposee] = useState<ReclamationNotesDetail | null>(null);
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ResultatCoursPublie>("/resultats", {
    token: accessToken,
    limit: 10,
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader title="Notes publiées" description="Vos notes officielles, les plus récentes d'abord." />
      {deposee && (
        <SuccessMessage>
          Réclamation déposée pour {deposee.coursTitre}.{" "}
          <Link href={`/etudiant/reclamations/${deposee.id}`} className="font-medium underline">
            Suivre la réclamation
          </Link>
        </SuccessMessage>
      )}

      {status === "loading" && <LoadingState label="Chargement de vos notes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Aucune note n'est encore publiée." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <div className="mt-4 space-y-4">
            {data.map((r) => (
              <article key={r.lotId} className="rounded-2xl border border-navy/10 bg-white p-4 md:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="break-words text-base font-semibold text-navy">{r.coursTitre}</h2>
                    <p className="break-words text-sm text-navy/60">
                      {r.coursCode} · {SESSION_LABELS[r.session]} · {r.anneeLibelle}
                    </p>
                    <p className="mt-1 text-xs text-navy/60">Publiées le {formatDateTime(r.publieLe)}</p>
                  </div>
                  {ouvert !== r.lotId && (
                    <button
                      type="button"
                      onClick={() => setOuvert(r.lotId)}
                      className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
                    >
                      Faire une réclamation
                    </button>
                  )}
                </div>
                <NotesEpreuves notes={r.notes} />
                {ouvert === r.lotId && (
                  <ReclamationSection
                    lotId={r.lotId}
                    onCreated={(reclamation) => {
                      setDeposee(reclamation);
                      setOuvert(null);
                    }}
                    onCancel={() => setOuvert(null)}
                  />
                )}
              </article>
            ))}
          </div>
          {meta && (
            <PaginationBar
              meta={meta}
              onPageChange={(page) => {
                setOuvert(null);
                setPage(page);
              }}
              itemLabel="cours"
            />
          )}
        </>
      )}
    </div>
  );
}
