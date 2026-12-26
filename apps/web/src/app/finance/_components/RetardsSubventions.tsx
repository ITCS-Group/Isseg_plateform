"use client";

import { useState } from "react";
import Link from "next/link";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { Subvention } from "@/lib/types/subventions";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_SUBVENTIONS, direEcart, nomTrimestre, PAGE_SUBVENTIONS } from "../_lib/subventions";

/**
 * Trimestres échus et pas entièrement reçus, tous exercices confondus. L'API
 * n'envoie aucune alerte d'elle-même : un gestionnaire la déclenche, et
 * l'API ignore les trimestres déjà signalés depuis peu.
 */
export function RetardsSubventions({ gere }: { gere: boolean }) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, refetch } = usePaginatedFetch<Subvention>(`${API_SUBVENTIONS}/retards`, {
    token: accessToken,
    limit: 5,
    enabled: !!accessToken,
  });
  const alerte = useSubmit();
  const [bilan, setBilan] = useState("");

  async function alerter() {
    setBilan("");
    const r = await alerte.run<{ trimestresAlertes: number; notifications: number }>(`${API_SUBVENTIONS}/alertes`, "POST");
    if (!r) return;
    setBilan(
      r.trimestresAlertes === 0
        ? "Ces retards ont déjà été signalés récemment : aucune nouvelle alerte."
        : `${r.trimestresAlertes} trimestre(s) signalé(s), ${r.notifications} personne(s) prévenue(s).`,
    );
    refetch();
  }

  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!data || !meta || meta.total === 0) return null;
  return (
    <section
      aria-labelledby="titre-retards"
      className="mt-6 rounded-2xl border border-status-red/30 bg-status-red/5 p-4 md:p-6"
    >
      <h2 id="titre-retards" className="text-base font-semibold text-navy">
        {meta.total === 1 ? "1 trimestre en retard" : `${meta.total} trimestres en retard`}
      </h2>
      <ul className="mt-2 space-y-1 text-sm text-navy">
        {data.map((s) => (
          <li key={s.id} className="break-words">
            <Link href={`${PAGE_SUBVENTIONS}/${s.id}`} className="font-medium underline underline-offset-2">
              {nomTrimestre(s.trimestre)} {s.exercice}
            </Link>{" "}
            : {direEcart(s.ecart).montant} à recevoir, attendus le {formatDate(s.dateEcheance)}
            {s.derniereAlerteLe && `, signalé le ${formatDate(s.derniereAlerteLe)}`}
          </li>
        ))}
      </ul>
      {meta.total > data.length && (
        <p className="mt-1 text-sm text-navy/70">Les plus anciens sont affichés ; les autres sont dans leur exercice.</p>
      )}
      {gere && (
        <button
          type="button"
          onClick={alerter}
          disabled={alerte.submitting}
          className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
        >
          {alerte.submitting ? "Envoi…" : "Prévenir la Direction et les finances"}
        </button>
      )}
      <div aria-live="polite">{bilan && <SuccessMessage>{bilan}</SuccessMessage>}</div>
      {alerte.error && <ErrorState message={alerte.error} />}
    </section>
  );
}
