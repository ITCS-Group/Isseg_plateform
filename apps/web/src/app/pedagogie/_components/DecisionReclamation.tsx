"use client";

import { useEffect, useState } from "react";
import type { ReclamationInstruiteDetail } from "@/lib/types/notes-etudiant";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";

type Decision = "FONDEE" | "NON_FONDEE";

const ACTIONS: { decision: Decision; bouton: string; hint: string; confirmer: string; succes: string }[] = [
  {
    decision: "FONDEE",
    bouton: "Réclamation fondée",
    hint: "L'étudiant lira ce motif. Aucune note ne change encore : une demande de correction devra être faite, puis approuvée.",
    confirmer: "Confirmer : fondée",
    succes: "Réclamation déclarée fondée. L'étudiant est prévenu.",
  },
  {
    decision: "NON_FONDEE",
    bouton: "Réclamation non fondée",
    hint: "L'étudiant lira ce motif. Ses notes restent celles qui ont été publiées.",
    confirmer: "Confirmer : non fondée",
    succes: "Réclamation déclarée non fondée. L'étudiant est prévenu.",
  },
];

/** Décision de la section, toujours motivée et définitive — POST /reclamations-notes/:id/decision. */
export function DecisionReclamation({
  reclamation,
  onDone,
  onRefresh,
  refreshing,
}: {
  reclamation: ReclamationInstruiteDetail;
  /** Reçoit la réclamation renvoyée par l'API après la décision. */
  onDone: (message: string, reclamation: ReclamationInstruiteDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [choix, setChoix] = useState<Decision | null>(null);
  const action = ACTIONS.find((a) => a.decision === choix);

  // Une autre version rend caducs le refus affiché et la décision en cours.
  useEffect(() => {
    reset();
    setChoix(null);
  }, [reclamation.version, reset]);

  function choisir(prochain: Decision | null) {
    reset();
    setChoix(prochain);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-decision">
      <h2 id="titre-decision" className="text-base font-semibold text-navy">
        Votre décision
      </h2>
      {!action && (
        <>
          <p className="mt-1 text-sm text-navy/60">Elle est définitive, et l&rsquo;étudiant en sera prévenu.</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {ACTIONS.map((a) => (
              <button
                key={a.decision}
                type="button"
                onClick={() => choisir(a.decision)}
                className={a.decision === "FONDEE" ? PRIMARY_BUTTON_CLASS : SECONDARY_BUTTON_CLASS}
              >
                {a.bouton}
              </button>
            ))}
          </div>
        </>
      )}
      {/* `key` : changer de décision repart d'un motif vide. */}
      {action && (
        <MotifForm
          key={action.decision}
          id="motif-decision"
          label="Motif de votre décision"
          hint={action.hint}
          submitLabel={action.confirmer}
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={async (motif) => {
            const resultat = await run<ReclamationInstruiteDetail>(
              `/reclamations-notes/${reclamation.id}/decision`,
              "POST",
              { decision: action.decision, motif, version: reclamation.version },
            );
            if (resultat) onDone(action.succes, resultat);
          }}
          onCancel={() => choisir(null)}
        />
      )}
      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser la réclamation" />
    </section>
  );
}
