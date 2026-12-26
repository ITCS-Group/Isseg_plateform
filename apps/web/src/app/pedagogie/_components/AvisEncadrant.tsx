"use client";

import { useEffect, useState } from "react";
import type { MemoireSuiviDetail } from "@/lib/types/memoires";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { CORRECTIONS_MAX } from "../_lib/memoires";

/** Avis de l'encadrant sur le manuscrit déposé — POST /memoires/:id/avis-encadrant. */
export function AvisEncadrant({
  memoire: m,
  onDone,
  onRefresh,
  refreshing,
}: {
  memoire: MemoireSuiviDetail;
  onDone: (message: string, memoire: MemoireSuiviDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<"autoriser" | "corriger" | null>(null);

  // Sur une autre version, par exemple un manuscrit remplacé, l'autorisation est à
  // redemander ; les corrections déjà rédigées restent, elles peuvent être longues.
  useEffect(() => {
    reset();
    setMode((m) => (m === "corriger" ? m : null));
  }, [m.version, reset]);

  function choisir(suivant: typeof mode) {
    reset();
    setMode(suivant);
  }

  async function envoyer(avis: "FAVORABLE" | "CORRECTIONS", message: string, motif?: string) {
    const suivant = await run<MemoireSuiviDetail>(`/memoires/${m.id}/avis-encadrant`, "POST", {
      version: m.version,
      avis,
      motif,
    });
    if (suivant) onDone(message, suivant);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-avis">
      <h2 id="titre-avis" className="text-base font-semibold text-navy">
        Votre avis
      </h2>
      {mode === null && (
        <>
          <p className="mt-1 text-sm text-navy/60">Lisez la version la plus récente du manuscrit avant de répondre.</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => choisir("autoriser")} className={PRIMARY_BUTTON_CLASS}>
              Autoriser la soutenance
            </button>
            <button type="button" onClick={() => choisir("corriger")} className={SECONDARY_BUTTON_CLASS}>
              Demander des corrections
            </button>
          </div>
        </>
      )}
      {mode === "autoriser" && (
        <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <p className="text-sm text-navy">
            Le manuscrit ne pourra plus être remplacé. L&rsquo;étudiant et la DGA Études seront prévenus.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => envoyer("FAVORABLE", "Soutenance autorisée.")}
              disabled={submitting}
              className={PRIMARY_BUTTON_CLASS}
            >
              {submitting ? "Envoi…" : "Confirmer l'autorisation"}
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
      {mode === "corriger" && (
        <MotifForm
          id="motif-corrections"
          label="Corrections demandées"
          hint="L'étudiant lira ces remarques, puis déposera une nouvelle version."
          max={CORRECTIONS_MAX}
          submitLabel="Envoyer les corrections"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => envoyer("CORRECTIONS", "Corrections demandées. L'étudiant est prévenu.", motif)}
          onCancel={() => choisir(null)}
        />
      )}
      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser le mémoire" />
    </section>
  );
}
