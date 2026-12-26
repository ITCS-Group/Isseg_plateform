"use client";

import { useState } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { EvenementOutbox } from "@/lib/types/supervision";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";

/** Types d'événements envoyés à une file ; un type inconnu s'affiche tel quel. */
const TYPES: Record<string, string> = {
  EmailNotificationRequested: "E-mail",
  DocumentGenerationDemandee: "Document PDF",
  MOODLE_UTILISATEUR_SYNC: "Moodle : compte",
  MOODLE_CATEGORIE_SYNC: "Moodle : catégorie",
  MOODLE_COURS_SYNC: "Moodle : cours",
  MOODLE_INSCRIPTION_SYNC: "Moodle : inscription",
  MOODLE_DESINSCRIPTION_SYNC: "Moodle : désinscription",
};

/** Envois que le relais a abandonnés — GET /outbox?statut=FAILED, POST /outbox/:id/relancer. */
export function EnvoisEnEchec({ onRelance }: { onRelance: () => void }) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, page, setPage, refetch } = usePaginatedFetch<EvenementOutbox>("/outbox", {
    token: accessToken,
    limit: 10,
    params: { statut: "FAILED" },
    enabled: !!accessToken,
  });
  const { submitting, error: refus, run, reset } = useSubmit();
  const [choisi, setChoisi] = useState("");
  const [message, setMessage] = useState("");

  function choisir(id: string) {
    reset();
    setMessage("");
    setChoisi(id);
  }

  async function relancer(e: EvenementOutbox) {
    if (!(await run(`/outbox/${e.id}/relancer`, "POST"))) return;
    setChoisi("");
    setMessage(`${TYPES[e.eventType] ?? e.eventType} : envoi relancé.`);
    if (page > 1 && data?.length === 1) setPage(page - 1);
    else refetch();
    onRelance();
  }

  return (
    <section
      aria-labelledby="titre-echecs"
      className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-5"
    >
      <h2 id="titre-echecs" className="text-base font-semibold text-navy">
        Envois en échec
      </h2>
      <p className="mt-1 text-sm text-navy/60">
        Abandonnés après plusieurs tentatives. Corrigez la cause avant de les relancer.
      </p>
      {message && <SuccessMessage>{message}</SuccessMessage>}
      {status === "loading" && <LoadingState label="Chargement des envois en échec…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && !data?.length && <p className="mt-3 text-sm text-navy">Aucun envoi en échec.</p>}
      {status === "ready" && !!data?.length && (
        <>
          <ul className="mt-3 divide-y divide-navy/10">
            {data.map((e) => (
              <li key={e.id} className="py-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-navy">{TYPES[e.eventType] ?? e.eventType}</p>
                    <p className="text-xs text-navy/60">
                      Demandé le {formatDateTime(e.createdAt)} · {e.attempts} tentative(s)
                    </p>
                    {e.lastError && <p className="mt-1 break-words text-xs text-status-red">{e.lastError}</p>}
                  </div>
                  {choisi !== e.id && (
                    <button
                      type="button"
                      onClick={() => choisir(e.id)}
                      disabled={submitting}
                      className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
                    >
                      Relancer
                    </button>
                  )}
                </div>
                {choisi === e.id && (
                  <>
                    <ConfirmPanel
                      id={`relance-${e.id}`}
                      tone="primary"
                      title="Relancer cet envoi ?"
                      confirmLabel="Confirmer la relance"
                      pendingLabel="Relance…"
                      pending={submitting}
                      onConfirm={() => relancer(e)}
                      onCancel={() => choisir("")}
                    >
                      Si une tentative avait en fait abouti, l&rsquo;envoi partira une deuxième fois : un e-mail peut
                      arriver en double.
                    </ConfirmPanel>
                    {refus && <ErrorState message={refus} />}
                  </>
                )}
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="envoi(s)" />}
        </>
      )}
    </section>
  );
}
