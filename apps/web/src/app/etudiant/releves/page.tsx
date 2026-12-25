"use client";

import { useState, type FormEvent } from "react";
import { RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { DemandeReleve, ReleveNotes } from "@/lib/types/documents-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { AnneeInscriptionSelect } from "../_components/AnneeInscriptionSelect";
import { BoutonPdf } from "../_components/BoutonPdf";
import { badgeReleve, fichierValide, useMesInscriptions } from "../_lib/documents";

function messageDemande(r: DemandeReleve): string {
  if (!r.nouveau) return `Vos résultats n'ont pas changé : le relevé ${r.numero} reste valable.`;
  const suite = r.remplace ? ` Il remplace le relevé ${r.remplace}.` : "";
  return `Le relevé ${r.numero} est en préparation.${suite}`;
}

/** Relevés de notes de l'étudiant — GET et POST /releves-notes/moi. */
export default function RelevesPage() {
  const { accessToken } = useAuthStore();
  const inscriptions = useMesInscriptions(accessToken);
  const [choix, setChoix] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const releves = usePaginatedFetch<ReleveNotes>("/releves-notes/moi", {
    token: accessToken,
    limit: 10,
    enabled: !!accessToken,
  });
  const anneeId = choix || inscriptions.data?.[0]?.anneeId || "";
  const { data, meta, status } = releves;

  async function demander(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !anneeId || pending) return;
    setPending(true);
    setMessage("");
    setError("");
    try {
      const releve = await apiFetch<DemandeReleve>("/releves-notes/moi", {
        method: "POST",
        token: accessToken,
        body: { anneeId },
      });
      setMessage(messageDemande(releve));
      releves.setPage(1);
      releves.refetch();
    } catch (err) {
      setError(mutationErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Relevés de notes"
        description="Un relevé est édité quand tous les résultats de l'année sont publiés et définitifs."
      />

      <form
        onSubmit={demander}
        className="mt-6 flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4 sm:flex-row sm:items-end"
      >
        <div className="min-w-0 flex-1">
          <Field label="Année universitaire" htmlFor="annee-releve">
            <AnneeInscriptionSelect
              id="annee-releve"
              inscriptions={inscriptions}
              value={anneeId}
              onChange={setChoix}
              disabled={pending}
            />
          </Field>
        </div>
        <button type="submit" disabled={pending || !anneeId} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Demande en cours…" : "Demander mon relevé"}
        </button>
      </form>
      {message && <SuccessMessage>{message}</SuccessMessage>}
      {error && <ErrorState message={error} />}

      <div className="mt-6 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-navy">Mes relevés</h2>
        <button
          type="button"
          onClick={() => {
            setMessage("");
            releves.refetch();
          }}
          disabled={status === "loading"}
          className={SECONDARY_BUTTON_CLASS}
        >
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
          Actualiser
        </button>
      </div>
      {status === "loading" && <LoadingState label="Chargement de vos relevés…" />}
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
                      <p className="mt-1 text-xs text-navy/60">Contactez la Scolarité pour relancer l&rsquo;édition.</p>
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
    </div>
  );
}
