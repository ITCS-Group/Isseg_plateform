"use client";

import { useEffect, useState } from "react";
import type { DecisionNotes, LotNotesDetail } from "@/lib/types/lots-notes";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { textesDecision } from "../_lib/lots-notes";

/** Miroir de MOTIF_DECISION_MAX (API). */
const MOTIF_DECISION_MAX = 2000;

const CLASSES_BOUTON: Record<DecisionNotes, string> = {
  APPROUVE: PRIMARY_BUTTON_CLASS,
  RENVOYE: SECONDARY_BUTTON_CLASS,
  REJETE: DANGER_BUTTON_CLASS,
};

/**
 * Décision à l'étape en cours, par l'enseignant ou un validateur —
 * POST /lots-notes/:id/decisions. Un renvoi ou un rejet est toujours motivé ;
 * une approbation se confirme.
 */
export function DecisionLot({
  lot,
  onDone,
  onRefresh,
  refreshing,
}: {
  lot: LotNotesDetail;
  /** Reçoit le lot renvoyé par l'API après une décision. */
  onDone: (message: string, lot: LotNotesDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [choix, setChoix] = useState<DecisionNotes | null>(null);

  // Une autre version du lot rend caducs le refus affiché et la décision en cours.
  useEffect(() => {
    reset();
    setChoix(null);
  }, [lot.version, reset]);

  const { titre, intro, actions } = textesDecision(lot.etapeCourante);
  const action = actions.find((a) => a.decision === choix);

  async function decider(decision: DecisionNotes, succes: string, motif?: string) {
    const resultat = await run<LotNotesDetail>(`/lots-notes/${lot.id}/decisions`, "POST", {
      decision,
      version: lot.version,
      ...(motif ? { motif } : {}),
    });
    if (resultat) onDone(succes, resultat);
  }

  function choisir(prochain: DecisionNotes | null) {
    reset();
    setChoix(prochain);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-decision">
      <h2 id="titre-decision" className="text-base font-semibold text-navy">
        {titre}
      </h2>

      {!action && (
        <>
          <p className="mt-1 text-sm text-navy/60">{intro}</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {actions.map((a) => (
              <button
                key={a.decision}
                type="button"
                onClick={() => choisir(a.decision)}
                className={CLASSES_BOUTON[a.decision]}
              >
                {a.bouton}
              </button>
            ))}
          </div>
        </>
      )}

      {action?.decision === "APPROUVE" && (
        <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <p className="text-sm text-navy">{action.explication}</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => decider(action.decision, action.succes)}
              disabled={submitting}
              className={PRIMARY_BUTTON_CLASS}
            >
              {submitting ? "Envoi…" : action.confirmer}
            </button>
            <button
              type="button"
              onClick={() => choisir(null)}
              disabled={submitting}
              className={SECONDARY_BUTTON_CLASS}
            >
              Revenir
            </button>
          </div>
        </div>
      )}

      {/* `key` : passer du renvoi au rejet repart d'un motif vide. */}
      {action && action.decision !== "APPROUVE" && (
        <MotifForm
          key={action.decision}
          id="motif-decision"
          label={action.motif}
          hint={action.explication}
          max={MOTIF_DECISION_MAX}
          submitLabel={action.confirmer}
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => decider(action.decision, action.succes, motif)}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser les notes" />
    </section>
  );
}
