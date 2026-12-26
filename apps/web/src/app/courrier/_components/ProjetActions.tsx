"use client";

import { useEffect, useState } from "react";
import type { ProjetActe, ProjetActeDetail, TexteProjetActe } from "@/lib/types/projets-actes";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { enRedaction, estAbandonnable, MOTIF_PROJET_MAX } from "../_lib/projets-actes";
import { ProjetForm } from "./ProjetForm";

type Mode = "modifier" | "soumettre" | "abandonner" | "signer" | "renvoyer";

const CHAMPS = ["rubrique", "objet", "corps"] as const;

/** Confirmation d'une action sans saisie. */
function Confirmation({
  texte,
  label,
  pending,
  onConfirm,
  onCancel,
}: {
  texte: string;
  label: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
      <p className="text-sm text-navy">{texte}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={onConfirm} disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Envoi…" : label}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          Revenir
        </button>
      </div>
    </div>
  );
}

/** Actions de la rédaction et de l'autorité sur un projet d'acte — PATCH et POST /projets-actes/:id/…. */
export function ProjetActions({
  projet: p,
  redaction,
  signature,
  onDone,
  onRefresh,
  refreshing,
}: {
  projet: ProjetActeDetail;
  redaction: boolean;
  signature: boolean;
  onDone: (message: string, projet: ProjetActe) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<Mode | null>(null);
  /** Version du texte à l'ouverture du formulaire, pour signaler celle d'un collègue. */
  const [versionOuverte, setVersionOuverte] = useState(p.revisionCourante);
  const modifiable = redaction && enRedaction(p.statut);

  // Une autre version rend caducs le refus affiché et l'action en cours, sauf
  // un texte en cours de rédaction : il reste, tant que le projet se modifie.
  useEffect(() => {
    reset();
    setMode((m) => (m === "modifier" && modifiable ? m : null));
  }, [p.version, modifiable, reset]);

  function choisir(suivant: Mode | null) {
    reset();
    setMode(suivant);
    setVersionOuverte(p.revisionCourante);
  }

  async function envoyer(chemin: string, method: "POST" | "PATCH", corps: object, message: string) {
    const projet = await run<ProjetActe>(`/projets-actes/${p.id}${chemin}`, method, { version: p.version, ...corps });
    if (!projet) return;
    setMode(null);
    onDone(message, projet);
  }

  function modifier(texte: TexteProjetActe) {
    // Seuls les champs changés partent : une rubrique retirée depuis serait sinon refusée.
    const changes = CHAMPS.filter((c) => texte[c] !== p[c]);
    return envoyer("", "PATCH", Object.fromEntries(changes.map((c) => [c, texte[c]])), "Texte enregistré.");
  }

  const signable = signature && p.statut === "SOUMIS";
  const abandonnable = redaction && estAbandonnable(p.statut);
  if (!modifiable && !signable && !abandonnable) return null;

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-actions">
      <h2 id="titre-actions" className="text-base font-semibold text-navy">
        {signable ? "Votre décision" : "Suite du projet"}
      </h2>

      {mode === null && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {signable && (
            <>
              <button type="button" onClick={() => choisir("signer")} className={PRIMARY_BUTTON_CLASS}>
                Signer
              </button>
              <button type="button" onClick={() => choisir("renvoyer")} className={SECONDARY_BUTTON_CLASS}>
                Renvoyer à la rédaction
              </button>
            </>
          )}
          {modifiable && (
            <>
              <button type="button" onClick={() => choisir("soumettre")} className={PRIMARY_BUTTON_CLASS}>
                Soumettre à la signature
              </button>
              <button type="button" onClick={() => choisir("modifier")} className={SECONDARY_BUTTON_CLASS}>
                Modifier le texte
              </button>
            </>
          )}
          {abandonnable && (
            <button type="button" onClick={() => choisir("abandonner")} className={DANGER_BUTTON_CLASS}>
              Abandonner le projet
            </button>
          )}
        </div>
      )}

      {mode === "modifier" && (
        <>
          {p.revisionCourante !== versionOuverte && (
            <p
              role="status"
              className="mt-3 rounded-xl border border-status-orange/30 bg-status-orange/5 p-3 text-sm text-status-orange"
            >
              Un collègue a enregistré la version {p.revisionCourante} pendant votre saisie. Comparez avec le texte
              affiché plus haut : le vôtre le remplacera.
            </p>
          )}
          <ProjetForm
            initial={p}
            submitLabel="Enregistrer le texte"
            pending={submitting}
            error=""
            onSubmit={modifier}
            onCancel={() => choisir(null)}
          />
        </>
      )}
      {mode === "soumettre" && (
        <Confirmation
          texte="Le texte ne se modifiera plus, sauf s'il vous est renvoyé. La Direction générale sera prévenue."
          label="Confirmer l'envoi"
          pending={submitting}
          onConfirm={() => envoyer("/soumission", "POST", {}, "Projet soumis à la signature.")}
          onCancel={() => choisir(null)}
        />
      )}
      {mode === "signer" && (
        <Confirmation
          texte={`Vous signez la version ${p.revisionCourante}, telle qu'affichée ci-dessus. L'acte prendra son numéro au registre. La signature est définitive.`}
          label="Confirmer la signature"
          pending={submitting}
          onConfirm={() =>
            envoyer(
              "/decision",
              "POST",
              { decision: "SIGNER", revision: p.revisionCourante },
              "Acte signé et enregistré au registre.",
            )
          }
          onCancel={() => choisir(null)}
        />
      )}
      {mode === "renvoyer" && (
        <MotifForm
          key="renvoyer"
          id="motif-renvoi"
          label="Ce qui est à reprendre"
          hint="Les rédacteurs liront ce motif, puis soumettront une nouvelle version."
          max={MOTIF_PROJET_MAX}
          submitLabel="Confirmer le renvoi"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) =>
            envoyer(
              "/decision",
              "POST",
              { decision: "RENVOYER", revision: p.revisionCourante, motif },
              "Projet renvoyé à la rédaction.",
            )
          }
          onCancel={() => choisir(null)}
        />
      )}
      {mode === "abandonner" && (
        <MotifForm
          key="abandonner"
          id="motif-abandon"
          label="Motif de l'abandon"
          hint="Définitif. Le projet et ses versions restent consultables."
          max={MOTIF_PROJET_MAX}
          submitLabel="Confirmer l'abandon"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => envoyer("/abandon", "POST", { motif }, "Projet abandonné.")}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser le projet" />
    </section>
  );
}
