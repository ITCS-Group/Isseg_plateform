"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { CourrierDetail } from "@/lib/types/courriers";
import type { Diffusion } from "@/lib/types/diffusions";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { direCible } from "../_lib/diffusions";
import { AccusesDiffusion } from "./AccusesDiffusion";
import { DiffusionForm } from "./DiffusionForm";

/** Diffusions d'un acte de la Direction générale, leurs accusés, et l'envoi pour le Secrétariat central. */
export function DiffusionsActe({ acte, modifiable }: { acte: CourrierDetail; modifiable: boolean }) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Diffusion>(
    `/courriers/${acte.id}/diffusions`,
    { token: accessToken, limit: 10, enabled: !!accessToken },
  );
  const [saisie, setSaisie] = useState(false);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [succes, setSucces] = useState("");

  function terminer(d: Diffusion) {
    setSaisie(false);
    setSucces(`Acte diffusé à ${d.compteurs.destinataires} destinataire(s).`);
    setPage(1);
    refetch();
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-diffusions">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="titre-diffusions" className="text-base font-semibold text-navy">
          Diffusion
        </h2>
        <button
          type="button"
          onClick={() => {
            setSucces("");
            refetch();
          }}
          disabled={status === "loading"}
          className={SECONDARY_BUTTON_CLASS}
        >
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
          Actualiser la liste
        </button>
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "loading" && !data && <LoadingState label="Chargement des diffusions…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {data?.length === 0 && <p className="mt-2 text-sm text-navy/60">Cet acte n&rsquo;a pas encore été diffusé.</p>}
      {data && data.length > 0 && (
        <>
          <ul className="mt-3 divide-y divide-navy/5">
            {data.map((d) => (
              <li key={d.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-navy">{direCible(d)}</p>
                    <p className="text-xs text-navy/60">Diffusé le {formatDateTime(d.createdAt)}</p>
                    <p className="text-sm text-navy/70">
                      Accusés reçus : {d.compteurs.accusees} sur {d.compteurs.destinataires}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOuverte(ouverte === d.id ? null : d.id)}
                    aria-expanded={ouverte === d.id}
                    className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
                  >
                    {ouverte === d.id ? "Masquer les accusés" : "Voir les accusés"}
                  </button>
                </div>
                {ouverte === d.id && <AccusesDiffusion chemin={`/courriers/${acte.id}/diffusions/${d.id}`} />}
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && (
            <PaginationBar meta={meta} onPageChange={setPage} itemLabel="diffusion(s)" />
          )}
        </>
      )}

      {modifiable &&
        (saisie ? (
          <DiffusionForm
            acteId={acte.id}
            diffusions={data ?? []}
            onDone={terminer}
            onCancel={() => setSaisie(false)}
          />
        ) : (
          <div className="mt-4">
            {acte.pieces.length === 0 && (
              <p className="mb-2 text-sm text-navy/60">Joignez d&rsquo;abord le scan de l&rsquo;acte signé.</p>
            )}
            <button
              type="button"
              onClick={() => {
                setSucces("");
                setSaisie(true);
              }}
              disabled={acte.pieces.length === 0}
              className={`${PRIMARY_BUTTON_CLASS} w-full sm:w-auto`}
            >
              Diffuser l&rsquo;acte
            </button>
          </div>
        ))}
    </section>
  );
}
