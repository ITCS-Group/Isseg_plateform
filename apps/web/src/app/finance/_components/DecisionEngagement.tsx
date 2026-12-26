"use client";

import { useEffect, useState } from "react";
import type { DecisionEngagement as Decision, Engagement, EngagementDetail } from "@/lib/types/engagements";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { blocageDecision, DECISIONS } from "../_lib/engagements";
import { MOTIF_ENGAGEMENT_MAX } from "./ConstitutionEngagement";

/**
 * Visa, signature ou prise en charge, selon l'étape — POST
 * /engagements-depense/:id/decision. Une approbation se confirme, un rejet se motive.
 */
export function DecisionEngagement({
  engagement: d,
  userId,
  onDone,
  onRefresh,
  refreshing,
}: {
  engagement: EngagementDetail;
  userId: string;
  onDone: (message: string, resultat: Engagement) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [choix, setChoix] = useState<Decision | null>(null);

  // Une autre version du dossier rend caducs le refus affiché et la décision en cours.
  useEffect(() => {
    reset();
    setChoix(null);
  }, [d.version, reset]);

  const textes = DECISIONS[d.statut];
  if (!textes) return null;
  const blocage = blocageDecision(d, userId);

  async function decider(decision: Decision, succes: string, motif?: string) {
    const resultat = await run<Engagement>(`/engagements-depense/${d.id}/decision`, "POST", {
      version: d.version,
      decision,
      ...(motif ? { motif } : {}),
    });
    if (resultat) onDone(succes, resultat);
  }

  function choisir(suivant: Decision | null) {
    reset();
    setChoix(suivant);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-decision">
      <h2 id="titre-decision" className="text-base font-semibold text-navy">
        {textes.titre}
      </h2>

      {choix === null && <p className="mt-1 text-sm text-navy/60">{blocage ?? textes.intro}</p>}
      {choix === null && !blocage && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={() => choisir("APPROUVE")} className={PRIMARY_BUTTON_CLASS}>
            {textes.bouton}
          </button>
          <button type="button" onClick={() => choisir("REJETE")} className={DANGER_BUTTON_CLASS}>
            Rejeter le dossier
          </button>
        </div>
      )}

      {choix === "APPROUVE" && (
        <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <p className="text-sm text-navy">{textes.portee}</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => decider("APPROUVE", textes.succes)}
              disabled={submitting}
              className={PRIMARY_BUTTON_CLASS}
            >
              {submitting ? "Envoi…" : textes.confirmer}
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

      {choix === "REJETE" && (
        <MotifForm
          id="motif-rejet"
          label="Motif du rejet"
          hint="Le dossier revient à la DAF, qui le corrige puis le retransmet depuis le début."
          max={MOTIF_ENGAGEMENT_MAX}
          submitLabel="Confirmer le rejet"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => decider("REJETE", "Dossier rejeté, renvoyé à la DAF.", motif)}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser le dossier" />
    </section>
  );
}
