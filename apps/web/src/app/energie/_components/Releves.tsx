"use client";

import { useState } from "react";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { formatMontant } from "@/app/finance/_lib/engagements";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { useAuthStore } from "@/lib/auth";
import type { ReleveCarburant, ReleveEtGroupe } from "@/lib/types/energie";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_GROUPES, formatLitres, MOTIF_ENERGIE_MAX } from "../_lib/energie";

/** Relevés d'un groupe, annulés compris — GET /groupes-electrogenes/:id/releves (paginé). */
export function Releves({
  groupeId,
  peutAnnuler,
  onAnnule,
  onRefresh,
}: {
  groupeId: string;
  peutAnnuler: boolean;
  onAnnule: (resultat: ReleveEtGroupe) => void;
  /** Relit le groupe et ses relevés. */
  onRefresh: () => void;
}) {
  const { accessToken } = useAuthStore();
  const { submitting, error: refus, run, reset } = useSubmit();
  const [ouvert, setOuvert] = useState<string | null>(null);
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ReleveCarburant>(
    `${API_GROUPES}/${groupeId}/releves`,
    { token: accessToken, limit: 10, params: { inclureAnnules: "true" }, enabled: !!accessToken },
  );

  async function annuler(id: string, motif: string) {
    const r = await run<ReleveEtGroupe>(`${API_GROUPES}/${groupeId}/releves/${id}/annulation`, "POST", { motif });
    if (r) onAnnule(r);
  }

  return (
    <section aria-labelledby="titre-releves" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-releves" className="text-base font-semibold text-navy">
        Relevés
      </h2>
      {status === "loading" && <LoadingState label="Chargement des relevés…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <p className="mt-1 text-sm text-navy/60">Aucun relevé enregistré.</p>}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-2 divide-y divide-navy/5">
            {data.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className={`text-sm font-medium text-navy ${r.annuleLe ? "line-through" : ""}`}>
                      {r.quantiteLitres
                        ? `${formatLitres(r.quantiteLitres)} livrés, niveau ${formatLitres(r.niveauLitres)}`
                        : `Niveau ${formatLitres(r.niveauLitres)}`}
                    </p>
                    <p className="break-words text-xs text-navy/60">
                      {[formatDateTime(r.releveLe), r.montant && formatMontant(r.montant), r.fournisseur]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {r.observations && (
                      <p className="mt-1 whitespace-pre-line break-words text-sm text-navy/70">{r.observations}</p>
                    )}
                    {r.annuleLe && (
                      <p className="mt-1 break-words text-sm text-status-red">
                        Annulé le {formatDateTime(r.annuleLe)} : {r.motifAnnulation}
                      </p>
                    )}
                  </div>
                  {peutAnnuler && !r.annuleLe && ouvert !== r.id && (
                    <button
                      type="button"
                      onClick={() => {
                        reset();
                        setOuvert(r.id);
                      }}
                      disabled={submitting}
                      aria-label={`Annuler le relevé du ${formatDateTime(r.releveLe)}`}
                      className={`${SECONDARY_BUTTON_CLASS} shrink-0`}
                    >
                      Annuler
                    </button>
                  )}
                </div>
                {ouvert === r.id && (
                  <>
                    <MotifForm
                      id="motif-releve"
                      label="Pourquoi annuler ce relevé ?"
                      hint="Le relevé reste visible, barré. Le niveau redevient celui du relevé précédent."
                      max={MOTIF_ENERGIE_MAX}
                      submitLabel="Confirmer l'annulation"
                      cancelLabel="Revenir"
                      pending={submitting}
                      error=""
                      onSubmit={(motif) => annuler(r.id, motif)}
                      onCancel={() => setOuvert(null)}
                    />
                    <ErreurAction
                      message={refus}
                      onRefresh={onRefresh}
                      refreshing={false}
                      label="Actualiser les relevés"
                    />
                  </>
                )}
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="relevé(s)" />}
        </>
      )}
    </section>
  );
}
