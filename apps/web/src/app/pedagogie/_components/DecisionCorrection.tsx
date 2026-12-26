"use client";

import { useEffect, useState } from "react";
import type { CorrectionNotes } from "@/lib/types/corrections-notes";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { MOTIF_CORRECTION_MAX } from "../_lib/corrections";

type Decision = "APPROUVEE" | "REFUSEE";

/** Approbation confirmée, ou refus motivé — POST /corrections-notes/:id/decision. */
export function DecisionCorrection({
  correction,
  onDone,
  onRefresh,
  refreshing,
}: {
  correction: CorrectionNotes;
  /** Reçoit la demande renvoyée par l'API après la décision. */
  onDone: (message: string, correction: CorrectionNotes) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [choix, setChoix] = useState<Decision | null>(null);

  // Une autre version rend caducs le refus affiché et la décision en cours.
  useEffect(() => {
    reset();
    setChoix(null);
  }, [correction.version, reset]);

  function choisir(prochain: Decision | null) {
    reset();
    setChoix(prochain);
  }

  async function decider(decision: Decision, succes: string, motif?: string) {
    const resultat = await run<CorrectionNotes>(`/corrections-notes/${correction.id}/decision`, "POST", {
      decision,
      version: correction.version,
      ...(motif ? { motif } : {}),
    });
    if (resultat) onDone(succes, resultat);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-decision">
      <h2 id="titre-decision" className="text-base font-semibold text-navy">
        Votre décision
      </h2>

      {!choix && (
        <>
          <p className="mt-1 text-sm text-navy/60">Elle est définitive et porte sur toutes les notes de la demande.</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => choisir("APPROUVEE")} className={PRIMARY_BUTTON_CLASS}>
              Approuver
            </button>
            <button type="button" onClick={() => choisir("REFUSEE")} className={DANGER_BUTTON_CLASS}>
              Refuser
            </button>
          </div>
        </>
      )}

      {choix === "APPROUVEE" && (
        <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <p className="text-sm text-navy">
            Les notes publiées seront remplacées. Les étudiants concernés, la Scolarité et le département seront
            prévenus.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => decider("APPROUVEE", "Correction approuvée. Les notes sont à jour.")}
              disabled={submitting}
              className={PRIMARY_BUTTON_CLASS}
            >
              {submitting ? "Envoi…" : "Confirmer l'approbation"}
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

      {choix === "REFUSEE" && (
        <MotifForm
          id="motif-decision"
          label="Motif du refus"
          hint="La personne qui a fait la demande lira ce motif. Aucune note ne changera."
          max={MOTIF_CORRECTION_MAX}
          submitLabel="Confirmer le refus"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => decider("REFUSEE", "Correction refusée. Les notes restent inchangées.", motif)}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} />
    </section>
  );
}
