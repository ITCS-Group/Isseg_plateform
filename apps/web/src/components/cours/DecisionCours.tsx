"use client";

import { useEffect, useState } from "react";
import type { DetailCours, StatutCours } from "@/lib/types/cours";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { MOTIF_COURS_MAX } from "./cours";

type Decision = Exclude<StatutCours, "EN_ATTENTE">;

const SUCCES: Record<Decision, string> = {
  APPROUVE: "Cours approuvé. Il peut maintenant être donné à une classe.",
  A_REVISER: "Cours renvoyé pour révision.",
  REJETE: "Cours rejeté.",
};

/** Approbation, renvoi ou rejet motivé — POST /cours-scenarises/:id/decision. */
export function DecisionCours({
  cours,
  onDone,
  onRefresh,
  refreshing,
}: {
  cours: DetailCours;
  /** Reçoit le cours renvoyé par l'API après la décision. */
  onDone: (message: string, cours: DetailCours) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [choix, setChoix] = useState<Decision | null>(null);

  // Une autre version rend caducs le refus affiché et la décision en cours.
  useEffect(() => {
    reset();
    setChoix(null);
  }, [cours.version, reset]);

  function choisir(prochain: Decision | null) {
    reset();
    setChoix(prochain);
  }

  async function decider(decision: Decision, motif?: string) {
    const resultat = await run<DetailCours>(`/cours-scenarises/${cours.id}/decision`, "POST", {
      decision,
      version: cours.version,
      ...(motif && { motif }),
    });
    if (resultat) onDone(SUCCES[decision], resultat);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-decision">
      <h2 id="titre-decision" className="text-base font-semibold text-navy">
        Votre décision
      </h2>

      {!choix && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button type="button" onClick={() => choisir("APPROUVE")} className={PRIMARY_BUTTON_CLASS}>
            Approuver
          </button>
          <button type="button" onClick={() => choisir("A_REVISER")} className={SECONDARY_BUTTON_CLASS}>
            Demander une révision
          </button>
          <button type="button" onClick={() => choisir("REJETE")} className={DANGER_BUTTON_CLASS}>
            Rejeter
          </button>
        </div>
      )}

      {choix === "APPROUVE" && (
        <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <p className="text-sm text-navy">
            Le cours ne pourra plus être modifié : ni son code, ni son intitulé, ni son titulaire.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => void decider("APPROUVE")}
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

      {(choix === "A_REVISER" || choix === "REJETE") && (
        <MotifForm
          key={choix}
          id="motif-decision"
          label={choix === "REJETE" ? "Motif du rejet" : "Ce qu'il faut corriger"}
          hint={
            choix === "REJETE"
              ? "Le titulaire lira ce motif. Le rejet est définitif : pour une simple correction, demandez une révision."
              : "Le titulaire lira ce texte, corrigera le cours et vous le soumettra à nouveau."
          }
          max={MOTIF_COURS_MAX}
          submitLabel={choix === "REJETE" ? "Confirmer le rejet" : "Renvoyer pour révision"}
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => void decider(choix, motif)}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser le cours" />
    </section>
  );
}
