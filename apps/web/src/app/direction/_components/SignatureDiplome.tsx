"use client";

import { useEffect, useState } from "react";
import type { DiplomeInstruitDetail } from "@/lib/types/diplomes";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { MOTIF_REFUS_MAX } from "../_lib/diplomes";

/**
 * Seconde signature d'un diplôme, ou refus motivé. La signature attribue un
 * numéro définitif : elle se confirme.
 */
export function SignatureDiplome({
  diplome: d,
  onDone,
  onRefresh,
  refreshing,
}: {
  diplome: DiplomeInstruitDetail;
  /** Reçoit le diplôme renvoyé par l'API après une action réussie. */
  onDone: (message: string, diplome: DiplomeInstruitDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<"signer" | "refuser" | null>(null);

  // Une autre version du diplôme rend caducs le refus affiché et l'action en cours.
  useEffect(() => {
    reset();
    setMode(null);
  }, [d.version, reset]);

  async function executer(action: "signature-direction" | "rejet", message: string, body: object = {}) {
    const resultat = await run<DiplomeInstruitDetail>(`/diplomes/${d.id}/${action}`, "POST", {
      version: d.version,
      ...body,
    });
    if (resultat) onDone(message, resultat);
  }

  function choisir(prochain: "signer" | "refuser" | null) {
    reset();
    setMode(prochain);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-signature">
      <h2 id="titre-signature" className="text-base font-semibold text-navy">
        Votre signature
      </h2>

      {mode === null && (
        <>
          <p className="mt-1 text-sm text-navy/60">Relisez le contenu du diplôme, puis signez-le ou refusez-le.</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => choisir("signer")} className={PRIMARY_BUTTON_CLASS}>
              Signer
            </button>
            <button type="button" onClick={() => choisir("refuser")} className={DANGER_BUTTON_CLASS}>
              Refuser de signer
            </button>
          </div>
        </>
      )}

      {mode === "signer" && (
        <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <p className="text-sm text-navy">
            Votre signature attribue au diplôme son numéro définitif et lance l&rsquo;édition du PDF. Elle ne se
            retire pas : seule une annulation motivée par la Scolarité reste possible ensuite.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => executer("signature-direction", "Diplôme signé. La Scolarité le remettra au titulaire.")}
              disabled={submitting}
              className={PRIMARY_BUTTON_CLASS}
            >
              {submitting ? "Signature…" : "Confirmer la signature"}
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

      {mode === "refuser" && (
        <MotifForm
          id="motif-refus"
          label="Motif du refus"
          hint="Lu par la Scolarité et par l'étudiant. Le refus est définitif : la Scolarité élaborera un nouveau diplôme."
          max={MOTIF_REFUS_MAX}
          submitLabel="Confirmer le refus"
          pending={submitting}
          error=""
          onSubmit={(motif) => executer("rejet", "Diplôme refusé. La Scolarité est prévenue.", { motif })}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction
        message={error}
        onRefresh={onRefresh}
        refreshing={refreshing}
        label="Actualiser le diplôme"
      />
    </section>
  );
}
