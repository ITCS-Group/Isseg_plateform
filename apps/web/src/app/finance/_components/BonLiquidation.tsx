"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import { telechargerFichier } from "@/lib/fichiers";
import type { LiquidationDetail } from "@/lib/types/liquidations";

/** PDF du bon de liquidation, préparé en arrière-plan après sa création. */
export function BonLiquidation({ liquidation: l }: { liquidation: LiquidationDetail }) {
  const { accessToken } = useAuthStore();
  const [enCours, setEnCours] = useState(false);
  const [error, setError] = useState("");
  const { bon } = l;

  async function telecharger(fichierId: string) {
    if (!accessToken) return;
    setEnCours(true);
    setError("");
    try {
      await telechargerFichier(fichierId, `${l.numero}.pdf`, accessToken);
    } catch (e) {
      setError(mutationErrorMessage(e));
    } finally {
      setEnCours(false);
    }
  }

  const etat = !bon
    ? "Aucun PDF n'a été édité pour ce bon."
    : bon.revoqueLe
      ? `Bon annulé le ${formatDate(bon.revoqueLe)} : il n'est plus valable.`
      : bon.statut === "ECHEC"
        ? "L'édition du PDF a échoué. L'administrateur peut la relancer."
        : bon.statut === "DEMANDE"
          ? "Le PDF est en préparation. Revenez dans un instant."
          : null;

  return (
    <section aria-labelledby="titre-bon" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-bon" className="text-base font-semibold text-navy">
        Bon de liquidation
      </h2>
      {etat && <p className="mt-1 text-sm text-navy/70">{etat}</p>}
      {bon?.fichierId && (
        <button
          type="button"
          onClick={() => bon.fichierId && telecharger(bon.fichierId)}
          disabled={enCours}
          className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
        >
          <Download size={16} strokeWidth={1.75} aria-hidden="true" />
          {enCours ? "Téléchargement…" : "Télécharger le PDF"}
        </button>
      )}
      {error && <ErrorState message={error} />}
    </section>
  );
}
