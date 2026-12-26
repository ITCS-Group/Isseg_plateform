"use client";

import { useEffect, useState } from "react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import type { Liquidation, LiquidationDetail } from "@/lib/types/liquidations";
import { formatMontant } from "../_lib/engagements";
import { API_LIQUIDATIONS, REFERENCE_PAIEMENT_MAX, TEXTE_LIQUIDATION_MAX } from "../_lib/liquidations";

/**
 * Suivi du mandat par l'agence comptable : prêt à payer, payé, ou annulé avec
 * motif. Le paiement s'enregistre une seule fois : l'API refuse une version
 * déjà utilisée, aucun nouvel essai n'est automatique.
 */
export function ActionsMandat({
  liquidation: l,
  userId,
  onDone,
  onRefresh,
  refreshing,
}: {
  liquidation: LiquidationDetail;
  userId: string;
  onDone: (message: string, resultat: Liquidation) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<"avancer" | "annuler" | null>(null);
  const [reference, setReference] = useState("");
  const { statut, version } = l.mandat;

  // Une autre version du mandat rend caducs le refus affiché et l'action en cours.
  useEffect(() => {
    reset();
    setMode(null);
  }, [version, reset]);

  const aPayer = statut === "PRET_A_PAYER";
  // Refus que l'API formule avec ses statuts internes : le mandat a déjà avancé.
  const erreur = error.startsWith("Un mandat au statut")
    ? "Ce mandat a changé entre-temps. Actualisez la liquidation pour voir où il en est."
    : error;
  const bloque = aPayer && l.createurId === userId;

  async function agir(action: string, message: string, corps: object = {}) {
    const resultat = await run<Liquidation>(`${API_LIQUIDATIONS}/${l.id}/mandat/${action}`, "POST", {
      version,
      ...corps,
    });
    if (resultat) onDone(message, resultat);
  }

  function choisir(suivant: typeof mode) {
    reset();
    setMode(suivant);
  }

  return (
    <section aria-labelledby="titre-mandat" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-mandat" className="text-base font-semibold text-navy">
        {aPayer ? "Paiement du mandat" : "Préparation du mandat"}
      </h2>
      {mode === null && (
        <>
          <p className="mt-1 text-sm text-navy/70">
            {bloque
              ? "Vous avez établi cette liquidation : une autre personne doit enregistrer le paiement."
              : aPayer
                ? "Enregistrez le paiement une fois le règlement fait. La plateforme ne verse aucun argent."
                : "Quand le mandat est préparé, déclarez-le prêt à payer."}
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            {!bloque && (
              <button
                type="button"
                onClick={() => (aPayer ? choisir("avancer") : agir("pret-a-payer", "Mandat prêt à payer."))}
                disabled={submitting}
                className={PRIMARY_BUTTON_CLASS}
              >
                {submitting ? "Envoi…" : aPayer ? "Enregistrer le paiement" : "Mandat prêt à payer"}
              </button>
            )}
            <button
              type="button"
              onClick={() => choisir("annuler")}
              disabled={submitting}
              className={DANGER_BUTTON_CLASS}
            >
              Annuler le mandat
            </button>
          </div>
        </>
      )}
      {mode === "avancer" && (
        <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <p className="text-sm text-navy">
            {formatMontant(l.montant)} payés à {l.engagement.beneficiaire} ? L&rsquo;enregistrement est définitif.
          </p>
          <div className="mt-3">
            <Field label="Référence du règlement" htmlFor="reference-paiement" hint="Facultatif : numéro de chèque ou de virement.">
              <input
                id="reference-paiement"
                maxLength={REFERENCE_PAIEMENT_MAX}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                disabled={submitting}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() =>
                agir("paiement", "Paiement enregistré.", { referencePaiement: reference.trim() || undefined })
              }
              disabled={submitting}
              className={PRIMARY_BUTTON_CLASS}
            >
              {submitting ? "Envoi…" : "Confirmer le paiement"}
            </button>
            <button type="button" onClick={() => choisir(null)} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
              Revenir
            </button>
          </div>
        </div>
      )}
      {mode === "annuler" && (
        <MotifForm
          id="motif-mandat"
          label="Motif de l'annulation"
          hint="Le montant redevient liquidable et le bon n'est plus valable. L'annulation est définitive."
          max={TEXTE_LIQUIDATION_MAX}
          submitLabel="Confirmer l'annulation"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => agir("annulation", "Mandat annulé.", { motif })}
          onCancel={() => choisir(null)}
        />
      )}
      <ErreurAction message={erreur} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser la liquidation" />
    </section>
  );
}
