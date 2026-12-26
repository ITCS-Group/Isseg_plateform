"use client";

import { useEffect, useState } from "react";
import type { ContenuCourrier, Courrier, CourrierDetail } from "@/lib/types/courriers";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { DANGER_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { CourrierForm, MOTIF_COURRIER_MAX } from "./CourrierForm";

/** Correction ou annulation d'un enregistrement, toujours motivée ; rien ne se supprime. */
export function CourrierActions({
  courrier: c,
  onDone,
  onRefresh,
  refreshing,
}: {
  courrier: CourrierDetail;
  onDone: (message: string, resultat: Courrier | CourrierDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<"correction" | "annulation" | null>(null);

  // Une autre version du courrier rend caducs le refus affiché et l'action en cours.
  useEffect(() => {
    reset();
    setMode(null);
  }, [c.version, reset]);

  function choisir(suivant: typeof mode) {
    reset();
    setMode(suivant);
  }

  async function corriger(contenu: ContenuCourrier, motif: string) {
    // Seuls les champs changés partent : une rubrique retirée depuis serait sinon refusée.
    const champs = (Object.keys(contenu) as (keyof ContenuCourrier)[]).filter((k) => contenu[k] !== c[k]);
    const resultat = await run<CourrierDetail>(`/courriers/${c.id}`, "PATCH", {
      version: c.version,
      motif,
      ...Object.fromEntries(champs.map((k) => [k, contenu[k]])),
    });
    if (resultat) onDone("Correction enregistrée.", resultat);
  }

  async function annuler(motif: string) {
    const resultat = await run<Courrier>(`/courriers/${c.id}/annulation`, "POST", { version: c.version, motif });
    if (resultat) onDone("Enregistrement annulé.", resultat);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-actions">
      <h2 id="titre-actions" className="text-base font-semibold text-navy">
        Rectifier l&rsquo;enregistrement
      </h2>

      {mode === null && (
        <>
          <p className="mt-1 text-sm text-navy/60">
            Corrigez une erreur de saisie. Annulez si le courrier n&rsquo;aurait pas dû être enregistré, ou pas dans
            ce registre.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => choisir("correction")} className={SECONDARY_BUTTON_CLASS}>
              Corriger
            </button>
            <button type="button" onClick={() => choisir("annulation")} className={DANGER_BUTTON_CLASS}>
              Annuler l&rsquo;enregistrement
            </button>
          </div>
        </>
      )}

      {mode === "correction" && (
        <CourrierForm
          registre={c.registre}
          initial={c}
          submitLabel="Enregistrer la correction"
          pending={submitting}
          error=""
          onSubmit={corriger}
          onCancel={() => choisir(null)}
        />
      )}

      {mode === "annulation" && (
        <MotifForm
          id="motif-annulation"
          label="Motif de l'annulation"
          hint={`Définitif. Le numéro ${c.numero} reste au registre et ne sera jamais réutilisé.`}
          max={MOTIF_COURRIER_MAX}
          submitLabel="Confirmer l'annulation"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={annuler}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser le courrier" />
    </section>
  );
}
