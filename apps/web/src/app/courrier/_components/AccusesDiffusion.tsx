"use client";

import { useId, useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { AccuseDestinataire, StatutAccuse } from "@/lib/types/diffusions";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { STATUTS_ACCUSE } from "../_lib/diffusions";

function etat({ lueLe, accuseLe }: AccuseDestinataire, accuseDemande: boolean): string {
  if (accuseLe) return `Accusé reçu le ${formatDateTime(accuseLe)}`;
  if (!lueLe) return "Pas encore lu";
  return `Lu le ${formatDateTime(lueLe)}${accuseDemande ? ", accusé attendu" : ""}`;
}

const LECTURES: StatutAccuse[] = ["NON_LU", "LU"];

/** Destinataires d'une diffusion et leurs accusés ; l'API journalise chaque consultation. */
export function AccusesDiffusion({
  chemin,
  accuseDemande = true,
}: {
  /** Diffusion d'un acte (/courriers/:id/diffusions/:id) ou annonce (/diffusions/:id). */
  chemin: string;
  accuseDemande?: boolean;
}) {
  const filtreId = `accuses-${useId()}`;
  const { accessToken } = useAuthStore();
  const [statut, setStatut] = useState<StatutAccuse | "">("");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<AccuseDestinataire>(
    `${chemin}/accuses`,
    { token: accessToken, limit: 20, params: statut ? { statut } : undefined, enabled: !!accessToken },
  );

  return (
    <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
      <div className="sm:max-w-xs">
        <Field label="Afficher" htmlFor={filtreId}>
          <select
            id={filtreId}
            value={statut}
            onChange={(e) => {
              setStatut(e.target.value as StatutAccuse | "");
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">Tous les destinataires</option>
            {(accuseDemande ? (Object.keys(STATUTS_ACCUSE) as StatutAccuse[]) : LECTURES).map((s) => (
              <option key={s} value={s}>
                {STATUTS_ACCUSE[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {status === "loading" && <LoadingState label="Chargement des destinataires…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <p className="mt-3 text-sm text-navy/60">Aucun destinataire dans cet état.</p>
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-3 divide-y divide-navy/5">
            {data.map((a) => (
              <li
                key={a.notificationId}
                className="flex flex-col gap-0.5 py-2 text-sm sm:flex-row sm:justify-between sm:gap-3"
              >
                <span className="min-w-0 break-words font-medium text-navy">
                  {a.nom} {a.prenom}
                </span>
                <span className={a.accuseLe ? "text-status-green" : "text-navy/60"}>{etat(a, accuseDemande)}</span>
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && (
            <PaginationBar meta={meta} onPageChange={setPage} itemLabel="destinataire(s)" />
          )}
        </>
      )}
    </div>
  );
}
