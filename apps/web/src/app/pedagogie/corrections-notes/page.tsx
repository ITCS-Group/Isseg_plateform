"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { CorrectionNotes } from "@/lib/types/corrections-notes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { lienCorrection } from "../_lib/corrections";

/** Corrections qui attendent la décision du compte — GET /corrections-notes/a-decider, les plus anciennes d'abord. */
export default function CorrectionsNotesPage() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<CorrectionNotes>(
    "/corrections-notes/a-decider",
    { token: accessToken, limit: 20, enabled: !!accessToken },
  );

  return (
    <div>
      <PageHeader
        title="Corrections à décider"
        description="Demandes de correction de notes publiées. Celles déjà décidées se lisent sur les notes de chaque cours."
      />
      {status === "loading" && <LoadingState label="Chargement des corrections…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message="Aucune correction n'attend votre décision." />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((c) => (
              <li key={c.id}>
                <Link
                  href={lienCorrection(c.id, false)}
                  className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
                >
                  <p className="break-words font-medium text-navy">{c.coursTitre}</p>
                  <p className="mt-1 break-words text-sm text-navy/60">
                    {c.coursCode} · {c.classeLibelle}
                  </p>
                  <p className="mt-1 break-words text-xs text-navy/60">
                    {c.lignes.length} note(s), demande du {formatDate(c.createdAt)} par {c.demandeurPrenom}{" "}
                    {c.demandeurNom}
                  </p>
                </Link>
              </li>
            ))}
          </ul>

          {/* Tablette et desktop : tableau */}
          <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 text-navy/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Cours</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Classe</th>
                  <th className="px-4 py-3 font-medium">Demande</th>
                  <th className="px-4 py-3 text-right font-medium">Notes</th>
                </tr>
              </thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id} className="border-b border-navy/5 last:border-0">
                    <td className="break-words px-4 py-3">
                      <Link
                        href={lienCorrection(c.id, false)}
                        className="font-medium text-navy underline-offset-2 hover:underline"
                      >
                        {c.coursTitre}
                      </Link>
                      <p className="text-xs text-navy/60">
                        {c.coursCode}
                        <span className="lg:hidden">, {c.classeLibelle}</span>
                      </p>
                    </td>
                    <td className="hidden break-words px-4 py-3 text-navy/70 lg:table-cell">{c.classeLibelle}</td>
                    <td className="break-words px-4 py-3 text-navy/70">
                      {formatDate(c.createdAt)}
                      <p className="text-xs text-navy/60">
                        {c.demandeurPrenom} {c.demandeurNom}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right text-navy/70">{c.lignes.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="correction(s)" />}
        </>
      )}
    </div>
  );
}
