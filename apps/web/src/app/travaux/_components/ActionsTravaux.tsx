"use client";

import { useEffect, useState } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { DANGER_BUTTON_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { formatMontant } from "@/app/finance/_lib/engagements";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import type { DemandeTravaux, DemandeTravauxDetail, StatutTravaux } from "@/lib/types/travaux";
import {
  API_TRAVAUX,
  MOTIF_TRAVAUX_MAX,
  OUVRIER_MAX,
  OUVRIERS_MAX,
  peutAnnuler,
  piecesManquantes,
  RAPPORT_MAX,
  TEXTE_TRAVAUX_MAX,
  traiteTravaux,
  TYPE_PIECE_LABELS,
  valideDevis,
} from "../_lib/travaux";
import { DevisForm } from "./DevisForm";
import { TexteForm } from "./TexteForm";

/** Ce que la demande attend, dit à qui n'a pas à le faire. */
const ATTENTE: Partial<Record<StatutTravaux, string>> = {
  SIGNALEE: "Le chargé des travaux doit constater le problème sur place.",
  CONSTATEE: "Le chargé des travaux doit établir un devis.",
  DEVIS_A_VALIDER: "Le devis attend la décision de la DAF.",
  DEVIS_VALIDE: "Le chargé des travaux doit lancer les travaux.",
  EN_EXECUTION: "Les travaux sont en cours.",
  TERMINEE: "Les travaux sont faits. Le chargé des travaux doit réunir la facture et le reçu, puis clore la demande.",
};

const lireOuvriers = (texte: string) =>
  texte
    .split("\n")
    .map((o) => o.trim())
    .filter(Boolean);

/** Refus que l'API formule avec ses codes internes, redits pour l'écran. */
function messageRefus(error: string): string {
  if (error.startsWith("Action impossible")) return "Cette demande a changé entre-temps. Actualisez-la pour voir où elle en est.";
  if (error.startsWith("Pièce(s) manquante(s)")) return "Joignez la facture et le reçu avant de clore la demande.";
  return error;
}

/** Étape attendue d'une demande, selon le compte : constat, devis, décision, travaux, rapport, clôture, annulation. */
export function ActionsTravaux({
  demande: d,
  userId,
  roles,
  onDone,
  onRefresh,
  refreshing,
}: {
  demande: DemandeTravauxDetail;
  userId: string;
  roles: readonly string[];
  /** L'API renvoie la demande, sans devis ni pièces pour la plupart des étapes. */
  onDone: (message: string, resultat: DemandeTravaux) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<"valider" | "refuser" | "clore" | "annuler" | null>(null);

  // Une autre version de la demande rend caducs le refus affiché et la confirmation ouverte.
  useEffect(() => {
    reset();
    setMode(null);
  }, [d.version, reset]);

  const attente = ATTENTE[d.statut];
  if (!attente) return null;

  const traite = traiteTravaux(roles);
  const devis = d.devis.find((v) => v.statut === "A_VALIDER");
  const annulable = peutAnnuler(d, userId, roles);
  const manquantes = piecesManquantes(d);

  async function agir(route: string, fait: string, corps: object = {}) {
    const r = await run<DemandeTravaux>(`${API_TRAVAUX}/${d.id}/${route}`, "POST", { version: d.version, ...corps });
    if (r) onDone(fait, r);
  }

  function choisir(suivant: typeof mode) {
    reset();
    setMode(suivant);
  }

  function etape() {
    if (d.statut === "DEVIS_A_VALIDER" && devis && valideDevis(roles)) {
      if (devis.etabliParId === userId || d.signaleParId === userId) {
        return (
          <p className="mt-1 text-sm text-navy/70">
            Vous avez {devis.etabliParId === userId ? "établi ce devis" : "signalé ce problème"} : une autre personne doit
            décider.
          </p>
        );
      }
      if (mode === "refuser") {
        return (
          <MotifForm
            id="motif-refus"
            label="Motif du refus"
            hint="Le chargé des travaux le lira et préparera un nouveau devis."
            max={MOTIF_TRAVAUX_MAX}
            submitLabel="Confirmer le refus"
            cancelLabel="Revenir"
            pending={submitting}
            error=""
            onSubmit={(motif) => agir(`devis/${devis.id}/decision`, "Devis refusé.", { decision: "REFUSE", motif })}
            onCancel={() => choisir(null)}
          />
        );
      }
      if (mode === "valider") {
        return (
          <ConfirmPanel
            id="validation-devis"
            title={`Valider ce devis de ${formatMontant(devis.montantTotal)} ?`}
            confirmLabel="Confirmer la validation"
            pendingLabel="Envoi…"
            pending={submitting}
            tone="primary"
            onConfirm={() => agir(`devis/${devis.id}/decision`, "Devis validé.", { decision: "VALIDE" })}
            onCancel={() => choisir(null)}
          >
            Les travaux pourront commencer. Cette décision ne se reprend pas.
          </ConfirmPanel>
        );
      }
      return (
        <>
          <p className="mt-1 text-sm text-navy/70">
            Devis n° {devis.rang} de {formatMontant(devis.montantTotal)}, détaillé plus bas.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => choisir("valider")} className={PRIMARY_BUTTON_CLASS}>
              Valider le devis
            </button>
            <button type="button" onClick={() => choisir("refuser")} className={DANGER_BUTTON_CLASS}>
              Refuser le devis
            </button>
          </div>
        </>
      );
    }
    if (!traite) return <p className="mt-1 text-sm text-navy/70">{attente}</p>;
    switch (d.statut) {
      case "SIGNALEE":
        return (
          <TexteForm
            key="constat"
            id="constat"
            label="Constat sur place"
            hint="Ce que vous avez vu et ce qu'il faut faire. Il ne se modifie plus ensuite."
            max={TEXTE_TRAVAUX_MAX}
            submitLabel="Enregistrer le constat"
            submitting={submitting}
            onSubmit={(constat) => agir("constat", "Constat enregistré.", { constat })}
          />
        );
      case "CONSTATEE":
        return (
          <>
            <p className="mt-1 text-sm text-navy/70">
              {d.devis.length > 0
                ? "Le dernier devis a été refusé : préparez-en un nouveau. Il part à la DAF et ne se modifie plus."
                : "Établissez le devis. Il part à la DAF et ne se modifie plus."}
            </p>
            <DevisForm submitting={submitting} onSubmit={(lignes) => agir("devis", "Devis soumis.", { lignes })} />
          </>
        );
      case "DEVIS_VALIDE":
        return (
          <TexteForm
            key="ouvriers"
            id="ouvriers"
            label="Ouvriers affectés"
            hint="Un nom par ligne. Une fois les travaux lancés, la demande ne s'annule plus."
            submitLabel="Lancer les travaux"
            submitting={submitting}
            controler={(texte) => {
              const noms = lireOuvriers(texte);
              if (noms.length > OUVRIERS_MAX) return `${OUVRIERS_MAX} ouvriers au plus.`;
              return noms.some((n) => n.length > OUVRIER_MAX) ? `${OUVRIER_MAX} caractères au plus par nom.` : "";
            }}
            onSubmit={(texte) => agir("execution", "Travaux lancés.", { ouvriers: lireOuvriers(texte) })}
          />
        );
      case "EN_EXECUTION":
        return (
          <TexteForm
            key="rapport"
            id="rapport"
            label="Rapport d'intervention"
            hint="Ce qui a été fait. L'enregistrer déclare les travaux terminés."
            max={RAPPORT_MAX}
            submitLabel="Terminer les travaux"
            submitting={submitting}
            onSubmit={(rapport) => agir("rapport", "Rapport enregistré.", { rapport })}
          />
        );
      case "TERMINEE":
        if (mode === "clore") {
          return (
            <ConfirmPanel
              id="cloture"
              title="Clore cette demande ?"
              confirmLabel="Confirmer la clôture"
              pendingLabel="Envoi…"
              pending={submitting}
              tone="primary"
              onConfirm={() => agir("cloture", "Demande close.")}
              onCancel={() => choisir(null)}
            >
              Plus aucune pièce ne pourra être jointe. La personne qui a signalé est prévenue.
            </ConfirmPanel>
          );
        }
        return (
          <>
            <p className="mt-1 text-sm text-navy/70">
              {manquantes.length > 0
                ? `À joindre avant de clore : ${manquantes.map((t) => TYPE_PIECE_LABELS[t].toLowerCase()).join(" et ")}.`
                : "Les pièces attendues sont là : la demande peut être close."}
            </p>
            <button
              type="button"
              onClick={() => choisir("clore")}
              className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
            >
              Clore la demande
            </button>
          </>
        );
      default:
        return <p className="mt-1 text-sm text-navy/70">{attente}</p>;
    }
  }

  return (
    <section aria-labelledby="titre-actions" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-actions" className="text-base font-semibold text-navy">
        Prochaine étape
      </h2>
      {mode === "annuler" ? (
        <MotifForm
          id="motif-annulation"
          label="Motif de l'annulation"
          hint="La demande ne pourra pas être rouverte."
          max={MOTIF_TRAVAUX_MAX}
          submitLabel="Confirmer l'annulation"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => agir("annulation", "Demande annulée.", { motif })}
          onCancel={() => choisir(null)}
        />
      ) : (
        etape()
      )}
      <ErreurAction message={messageRefus(error)} onRefresh={onRefresh} refreshing={refreshing} />
      {annulable && mode === null && (
        <div className="mt-4 border-t border-navy/10 pt-4">
          <button
            type="button"
            onClick={() => choisir("annuler")}
            disabled={submitting}
            className={`${DANGER_BUTTON_CLASS} w-full sm:w-auto`}
          >
            Annuler la demande
          </button>
        </div>
      )}
    </section>
  );
}
