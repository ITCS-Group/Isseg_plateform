import { RefreshCw } from "lucide-react";
import type { ReleveNotes } from "@/lib/types/documents-etudiant";
import type { UsePaginatedFetchResult } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { badgeReleve, fichierValide } from "../_lib/documents";
import { BoutonPdf } from "./BoutonPdf";

/** Relevés d'un étudiant, les plus récents d'abord : les siens, ou ceux que lit la Scolarité. */
export function ListeReleves({
  titre,
  releves,
  consigneEchec,
  onActualiser,
}: {
  titre: string;
  releves: UsePaginatedFetchResult<ReleveNotes>;
  /** Que faire d'un relevé dont le PDF n'a pas pu être produit. */
  consigneEchec: string;
  onActualiser: () => void;
}) {
  const { data, meta, status } = releves;
  return (
    <>
      <div className="mt-6 flex items-center justify-between gap-3">
        <h2 className="min-w-0 break-words text-base font-semibold text-navy">{titre}</h2>
        <button
          type="button"
          onClick={onActualiser}
          disabled={status === "loading"}
          className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
        >
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
          Actualiser
        </button>
      </div>
      {status === "loading" && <LoadingState label="Chargement des relevés…" />}
      {status === "error" && <ErrorState message={releves.error} onRetry={releves.refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Aucun relevé édité pour le moment." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((r) => {
              const fichierId = fichierValide(r);
              return (
                <li
                  key={r.documentId}
                  className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="break-words font-medium text-navy">{r.numero}</p>
                      <StatusBadge {...badgeReleve(r)} />
                    </div>
                    <p className="mt-1 break-words text-sm text-navy/60">
                      {r.anneeLibelle} · {r.classeLibelle}
                    </p>
                    <p className="mt-1 text-xs text-navy/60">Demandé le {formatDateTime(r.demandeLe)}</p>
                    {r.statut === "ECHEC" && !r.revoqueLe && (
                      <p className="mt-1 text-xs text-navy/60">{consigneEchec}</p>
                    )}
                  </div>
                  {fichierId && <BoutonPdf fichierId={fichierId} numero={r.numero} />}
                </li>
              );
            })}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={releves.setPage} itemLabel="relevé(s)" />}
        </>
      )}
    </>
  );
}
