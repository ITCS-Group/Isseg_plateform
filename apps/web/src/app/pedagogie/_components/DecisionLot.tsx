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
import { ETAPE_NOTES_LABELS, etapeVoisine } from "../_lib/lots-notes";

/** Miroir de MOTIF_DECISION_MAX (API). */
const MOTIF_DECISION_MAX = 2000;

/**
 * Décision d'un validateur à l'étape en cours — POST /lots-notes/:id/decisions.
 * Un renvoi ou un rejet est toujours motivé ; une approbation se confirme.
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

  const suivante = etapeVoisine(lot.etapeCourante, 1);
  const precedente = ETAPE_NOTES_LABELS[etapeVoisine(lot.etapeCourante, -1)];
  const publication = suivante === "PUBLIE";

  async function decider(decision: DecisionNotes, motif?: string) {
    const resultat = await run<LotNotesDetail>(`/lots-notes/${lot.id}/decisions`, "POST", {
      decision,
      version: lot.version,
      ...(motif ? { motif } : {}),
    });
    if (!resultat) return;
    const messages: Record<DecisionNotes, string> = {
      APPROUVE: publication
        ? "Notes publiées. Les étudiants sont prévenus."
        : `Notes approuvées. Étape suivante : ${ETAPE_NOTES_LABELS[suivante]}.`,
      RENVOYE: `Notes renvoyées. Étape en cours : ${precedente}.`,
      REJETE: "Notes rejetées. L'enseignant est prévenu et peut les corriger.",
    };
    onDone(messages[decision], resultat);
  }

  function choisir(prochain: DecisionNotes | null) {
    reset();
    setChoix(prochain);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-decision">
      <h2 id="titre-decision" className="text-base font-semibold text-navy">
        Votre décision
      </h2>

      {choix === null && (
        <>
          <p className="mt-1 text-sm text-navy/60">
            Étape : {ETAPE_NOTES_LABELS[lot.etapeCourante]}. Vous validez toutes les notes du cours ensemble.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button type="button" onClick={() => choisir("APPROUVE")} className={PRIMARY_BUTTON_CLASS}>
              {publication ? "Approuver et publier" : "Approuver"}
            </button>
            <button type="button" onClick={() => choisir("RENVOYE")} className={SECONDARY_BUTTON_CLASS}>
              Renvoyer à l&rsquo;étape précédente
            </button>
            <button type="button" onClick={() => choisir("REJETE")} className={DANGER_BUTTON_CLASS}>
              Rejeter
            </button>
          </div>
        </>
      )}

      {choix === "APPROUVE" && (
        <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <p className="text-sm text-navy">
            {publication
              ? "Les notes seront publiées et chaque étudiant sera prévenu. Elles ne changeront plus que par une correction formelle."
              : `Les notes passeront à l'étape suivante : ${ETAPE_NOTES_LABELS[suivante]}.`}
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => decider("APPROUVE")}
              disabled={submitting}
              className={PRIMARY_BUTTON_CLASS}
            >
              {submitting ? "Envoi…" : publication ? "Confirmer la publication" : "Confirmer l'approbation"}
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
      {(choix === "RENVOYE" || choix === "REJETE") && (
        <MotifForm
          key={choix}
          id="motif-decision"
          label={choix === "RENVOYE" ? "Motif du renvoi" : "Motif du rejet"}
          hint={
            choix === "RENVOYE"
              ? `Les notes reviendront à l'étape précédente : ${precedente}.`
              : "Les notes reviendront à l'enseignant, qui pourra les modifier. Tout le circuit recommencera, présentation aux étudiants comprise."
          }
          max={MOTIF_DECISION_MAX}
          submitLabel={choix === "RENVOYE" ? "Confirmer le renvoi" : "Confirmer le rejet"}
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => decider(choix, motif)}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser les notes" />
    </section>
  );
}
