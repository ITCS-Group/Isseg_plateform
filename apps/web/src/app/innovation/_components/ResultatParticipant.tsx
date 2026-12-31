"use client";

import { useEffect, useState } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import type { ParticipantCertification } from "@/lib/types/certifications";
import { MOTIF_ECHEC_MAX } from "../_lib/certifications";

type Action = "reussite" | "echec" | "annulation" | "retrait";

/** Résultat d'un participant, son annulation, ou le retrait d'une inscription faite par erreur. */
export function ResultatParticipant({
  api,
  participant: p,
  onDone,
  onRetire,
  onRefresh,
  refreshing,
}: {
  api: string;
  participant: ParticipantCertification;
  onDone: (message: string, participant: ParticipantCertification) => void;
  onRetire: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [action, setAction] = useState<Action | null>(null);

  // Une autre version rend caducs le refus affiché et l'action en cours.
  useEffect(() => {
    reset();
    setAction(null);
  }, [p.version, reset]);

  const certifie = !!p.certificat && !p.certificat.revoqueLe;
  const retirable = p.reussi === null && p.assiduite.relevees === 0 && !p.certificat;

  function choisir(prochaine: Action | null) {
    reset();
    setAction(prochaine);
  }

  async function prononcer(reussi: boolean, motif?: string) {
    const suivant = await run<ParticipantCertification>(`${api}/resultat`, "POST", { reussi, motif, version: p.version });
    if (suivant) onDone(reussi ? "Réussite prononcée. Le certificat se demande depuis la session." : "Échec enregistré.", suivant);
  }

  async function annuler() {
    const suivant = await run<ParticipantCertification>(`${api}/resultat?version=${p.version}`, "DELETE");
    if (suivant) onDone("Résultat annulé.", suivant);
  }

  async function retirer() {
    if ((await run(`${api}?version=${p.version}`, "DELETE")) !== null) onRetire();
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-decision">
      <h2 id="titre-decision" className="text-base font-semibold text-navy">
        {p.reussi === null ? "Prononcer le résultat" : "Corriger le résultat"}
      </h2>
      {p.obstacle && <p className="mt-1 text-sm text-status-orange">Réussite impossible pour l&rsquo;instant. {p.obstacle}.</p>}
      {certifie && (
        <p className="mt-1 text-sm text-navy/70">
          Le certificat est en vigueur : l&rsquo;administrateur doit le révoquer avant que le résultat puisse être annulé.
        </p>
      )}

      {!action && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {p.reussi === null && !p.obstacle && (
            <button type="button" onClick={() => choisir("reussite")} className={PRIMARY_BUTTON_CLASS}>
              Prononcer la réussite
            </button>
          )}
          {p.reussi === null && (
            <button type="button" onClick={() => choisir("echec")} className={DANGER_BUTTON_CLASS}>
              Prononcer l&rsquo;échec
            </button>
          )}
          {p.reussi !== null && !certifie && (
            <button type="button" onClick={() => choisir("annulation")} className={DANGER_BUTTON_CLASS}>
              Annuler le résultat
            </button>
          )}
          {retirable && (
            <button type="button" onClick={() => choisir("retrait")} className={SECONDARY_BUTTON_CLASS}>
              Retirer l&rsquo;inscription
            </button>
          )}
        </div>
      )}

      {action === "reussite" && (
        <ConfirmPanel
          id="reussite"
          title={`Prononcer la réussite de ${p.prenom} ${p.nom} ?`}
          confirmLabel="Confirmer la réussite"
          pendingLabel="Envoi…"
          pending={submitting}
          tone="primary"
          onConfirm={() => void prononcer(true)}
          onCancel={() => choisir(null)}
        >
          Sa fiche et ses présences ne changeront plus. Vérifiez le nom et la date de naissance, qui figureront sur le
          certificat.
        </ConfirmPanel>
      )}
      {action === "echec" && (
        <MotifForm
          id="motif-echec"
          label="Motif de l'échec"
          hint="Sa fiche et ses présences ne changeront plus, sauf si le résultat est annulé."
          max={MOTIF_ECHEC_MAX}
          submitLabel="Confirmer l'échec"
          pending={submitting}
          error=""
          onSubmit={(motif) => void prononcer(false, motif)}
          onCancel={() => choisir(null)}
        />
      )}
      {action === "annulation" && (
        <ConfirmPanel
          id="annulation"
          title="Annuler ce résultat ?"
          confirmLabel="Annuler le résultat"
          pendingLabel="Envoi…"
          pending={submitting}
          tone="danger"
          cancelLabel="Garder"
          onConfirm={() => void annuler()}
          onCancel={() => choisir(null)}
        >
          La fiche et les présences redeviendront modifiables, et le résultat sera à prononcer de nouveau.
        </ConfirmPanel>
      )}
      {action === "retrait" && (
        <ConfirmPanel
          id="retrait"
          title={`Retirer l'inscription de ${p.prenom} ${p.nom} ?`}
          confirmLabel="Retirer l'inscription"
          pendingLabel="Retrait…"
          pending={submitting}
          tone="danger"
          onConfirm={() => void retirer()}
          onCancel={() => choisir(null)}
        >
          Sa fiche sera supprimée. À n&rsquo;utiliser que pour une inscription faite par erreur.
        </ConfirmPanel>
      )}
      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser la fiche" />
    </section>
  );
}
