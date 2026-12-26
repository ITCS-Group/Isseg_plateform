"use client";

import { useState } from "react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_MARCHES } from "../_lib/marches";

/**
 * Nombre de marchés dont l'échéance d'étape est dépassée. L'API n'envoie
 * aucune alerte d'elle-même : un gestionnaire la déclenche, et l'API ignore
 * les marchés déjà signalés depuis peu.
 */
export function RetardsMarches({ gere, onVoir }: { gere: boolean; onVoir: () => void }) {
  const { accessToken } = useAuthStore();
  const { meta, status, error, refetch } = usePaginatedFetch<unknown>(`${API_MARCHES}/retards`, {
    token: accessToken,
    limit: 1,
    enabled: !!accessToken,
  });
  const alerte = useSubmit();
  const [bilan, setBilan] = useState("");

  async function alerter() {
    setBilan("");
    const r = await alerte.run<{ alertes: number; notifications: number }>(`${API_MARCHES}/alertes`, "POST");
    if (!r) return;
    setBilan(
      r.alertes === 0
        ? "Ces retards ont déjà été signalés récemment : aucune nouvelle alerte."
        : `${r.alertes} marché(s) signalé(s), ${r.notifications} notification(s) envoyée(s).`,
    );
  }

  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!meta || meta.total === 0) return null;
  return (
    <section
      aria-labelledby="titre-retards"
      className="mt-6 rounded-2xl border border-status-red/30 bg-status-red/5 p-4"
    >
      <h2 id="titre-retards" className="text-base font-semibold text-navy">
        {meta.total === 1 ? "1 marché en retard" : `${meta.total} marchés en retard`}
      </h2>
      <p className="mt-1 text-sm text-navy/70">L&rsquo;échéance de leur étape est dépassée.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={onVoir} className={SECONDARY_BUTTON_CLASS}>
          Voir les retards
        </button>
        {gere && (
          <button type="button" onClick={alerter} disabled={alerte.submitting} className={SECONDARY_BUTTON_CLASS}>
            {alerte.submitting ? "Envoi…" : "Alerter les responsables"}
          </button>
        )}
      </div>
      <div aria-live="polite">{bilan && <SuccessMessage>{bilan}</SuccessMessage>}</div>
      {alerte.error && <ErrorState message={alerte.error} />}
    </section>
  );
}
