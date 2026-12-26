"use client";

import { useEffect, useState } from "react";
import type { ContenuEngagement, Engagement, EngagementDetail } from "@/lib/types/engagements";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { EngagementForm } from "./EngagementForm";

/** Miroir de la limite des motifs (AnnulerEngagementDto, DeciderEngagementDto). */
export const MOTIF_ENGAGEMENT_MAX = 1000;

type Mode = "transmission" | "modification" | "annulation";

/** Actions de la DAF sur un brouillon ou un dossier rejeté : transmettre, modifier, annuler. */
export function ConstitutionEngagement({
  engagement: d,
  onDone,
  onRefresh,
  refreshing,
}: {
  engagement: EngagementDetail;
  /** Reçoit la réponse de l'API ; `EngagementDetail` pour une modification seulement. */
  onDone: (message: string, resultat: Engagement | EngagementDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<Mode | null>(null);

  // Une autre version du dossier rend caducs le refus affiché et l'action en cours.
  useEffect(() => {
    reset();
    setMode(null);
  }, [d.version, reset]);

  const base = `/engagements-depense/${d.id}`;
  const manquantes = d.completude.piecesExigees.filter((p) => p.obligatoire && !p.fournie);

  function choisir(suivant: Mode | null) {
    reset();
    setMode(suivant);
  }

  async function transmettre() {
    const resultat = await run<Engagement>(`${base}/transmission`, "POST", { version: d.version });
    if (resultat) onDone(`Dossier ${resultat.numero} transmis au contrôle financier.`, resultat);
  }

  async function modifier(contenu: ContenuEngagement) {
    const resultat = await run<EngagementDetail>(base, "PATCH", { version: d.version, ...contenu });
    if (resultat) onDone("Dossier modifié.", resultat);
  }

  async function annuler(motif: string) {
    const resultat = await run<Engagement>(`${base}/annulation`, "POST", { version: d.version, motif });
    if (resultat) onDone("Dossier annulé.", resultat);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-actions">
      <h2 id="titre-actions" className="text-base font-semibold text-navy">
        {d.statut === "REJETE" ? "Corriger et retransmettre" : "Constituer le dossier"}
      </h2>

      {mode === null && (
        <>
          <p className="mt-1 text-sm text-navy/60">
            {manquantes.length > 0
              ? `À joindre avant la transmission : ${manquantes.map((p) => p.libelle).join(", ")}.`
              : d.pieces.length === 0
                ? "Joignez les pièces justificatives, puis transmettez le dossier."
                : "Relisez le contenu et les pièces, puis transmettez le dossier."}
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              onClick={() => choisir("transmission")}
              disabled={manquantes.length > 0}
              className={PRIMARY_BUTTON_CLASS}
            >
              Transmettre au contrôle financier
            </button>
            <button type="button" onClick={() => choisir("modification")} className={SECONDARY_BUTTON_CLASS}>
              Modifier le contenu
            </button>
            <button type="button" onClick={() => choisir("annulation")} className={DANGER_BUTTON_CLASS}>
              Annuler le dossier
            </button>
          </div>
        </>
      )}

      {mode === "transmission" && (
        <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <p className="text-sm text-navy">
            {d.numero
              ? `Le dossier garde le numéro ${d.numero} et repasse toutes les étapes.`
              : "Le dossier reçoit un numéro officiel."}{" "}
            Il ne sera plus modifiable, sauf s&rsquo;il est rejeté.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={transmettre} disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
              {submitting ? "Envoi…" : "Confirmer la transmission"}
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

      {mode === "modification" && (
        <EngagementForm
          initial={d}
          typeActuel={d.completude.typeDepense}
          submitLabel="Enregistrer"
          pending={submitting}
          error=""
          onSubmit={modifier}
          onCancel={() => choisir(null)}
        />
      )}

      {mode === "annulation" && (
        <MotifForm
          id="motif-annulation"
          label="Motif de l'annulation"
          hint="Définitif. Le motif reste dans l'historique du dossier."
          max={MOTIF_ENGAGEMENT_MAX}
          submitLabel="Confirmer l'annulation"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={annuler}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser le dossier" />
    </section>
  );
}
