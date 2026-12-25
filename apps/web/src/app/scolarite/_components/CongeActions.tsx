"use client";

import { useEffect, useState } from "react";
import type { CongeScolariteDetail, ContenuConge, InstanceCircuit } from "@/lib/types/conges-scolarite";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ETAPE_AVIS_SCOLARITE, MOTIF_ANNULATION_MAX } from "../_lib/conges";
import { CongeForm } from "./CongeForm";
import { DecisionCircuitForm } from "./DecisionCircuitForm";
import { ErreurAction } from "./ErreurAction";

interface CongeActionsProps {
  conge: CongeScolariteDetail;
  /** Instruction en cours ; null tant qu'elle n'est pas chargée ou lisible. */
  instance: InstanceCircuit | null;
  userId: string;
  onDone: (message: string, conge: CongeScolariteDetail) => void;
  onAvis: (instance: InstanceCircuit) => void;
  onRefresh: () => void;
  refreshing: boolean;
}

/**
 * Suite d'une demande de congé côté Scolarité : brouillon à compléter et à
 * soumettre, puis avis. La décision revient à la direction.
 */
export function CongeActions({
  conge: c,
  instance,
  userId,
  onDone,
  onAvis,
  onRefresh,
  refreshing,
}: CongeActionsProps) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<"modifier" | "annuler" | null>(null);

  // Une autre version de la demande rend caducs le refus affiché et la saisie en cours.
  useEffect(() => {
    reset();
    setMode(null);
  }, [c.version, reset]);

  if (c.statut !== "BROUILLON" && c.statut !== "EN_INSTRUCTION") return null;

  const brouillon = c.statut === "BROUILLON";
  const avisAttendu = c.circuit?.etapeEnCours === ETAPE_AVIS_SCOLARITE;
  // Règle de l'API : une demande soumise ne s'annule que par le compte qui l'a soumise.
  const annulable = brouillon || instance?.initiateurId === userId;
  const base = `/conges-academiques/${c.id}`;

  async function executer(message: string, chemin: string, methode: "POST" | "PATCH", body: object = {}) {
    const resultat = await run<CongeScolariteDetail>(chemin, methode, { version: c.version, ...body });
    if (resultat) onDone(message, resultat);
  }

  function choisir(prochain: "modifier" | "annuler" | null) {
    reset();
    setMode(prochain);
  }

  if (mode === "modifier") {
    return (
      <CongeForm
        initial={c}
        submitLabel="Enregistrer le brouillon"
        pending={submitting}
        error={error}
        onSubmit={(contenu: ContenuConge) => executer("Brouillon enregistré.", base, "PATCH", contenu)}
        onCancel={() => choisir(null)}
      />
    );
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-etape">
      <h2 id="titre-etape" className="text-base font-semibold text-navy">
        Prochaine étape
      </h2>
      <p className="mt-1 text-sm text-navy/60">
        {brouillon
          ? c.pieces.length === 0
            ? "Joignez au moins un justificatif, puis soumettez la demande. L'étudiant la verra alors dans son espace."
            : "Vérifiez la demande, puis soumettez-la. Elle ne sera plus modifiable et l'étudiant la verra dans son espace."
          : avisAttendu
            ? "Donnez l'avis de la Scolarité. La direction décidera ensuite."
            : "La Scolarité a donné son avis. La décision de la direction est attendue."}
      </p>

      {mode === null && brouillon && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => executer("Demande soumise.", `${base}/soumission`, "POST")}
            disabled={submitting}
            className={PRIMARY_BUTTON_CLASS}
          >
            {submitting ? "Soumission…" : "Soumettre la demande"}
          </button>
          <button
            type="button"
            onClick={() => choisir("modifier")}
            disabled={submitting}
            className={SECONDARY_BUTTON_CLASS}
          >
            Modifier
          </button>
        </div>
      )}
      {mode === null && avisAttendu && instance && (
        <DecisionCircuitForm
          instance={instance}
          label="Avis de la Scolarité"
          choix={["FAVORABLE", "DEFAVORABLE"]}
          hint="lu par la direction."
          submitLabel="Transmettre l'avis"
          onDone={onAvis}
          onRefresh={onRefresh}
          refreshing={refreshing}
        />
      )}
      {mode === null && <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} />}

      {mode === null && annulable && (
        <div className="mt-4 border-t border-navy/10 pt-1">
          <button
            type="button"
            onClick={() => choisir("annuler")}
            disabled={submitting}
            className={`${DANGER_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
          >
            Annuler la demande
          </button>
        </div>
      )}
      {mode === null && !annulable && instance && (
        <p className="mt-4 text-sm text-navy/60">Seul l&rsquo;agent qui a soumis la demande peut l&rsquo;annuler.</p>
      )}
      {mode === "annuler" && (
        <>
          <MotifForm
            id="motif-annulation"
            label="Motif de l'annulation"
            hint={
              brouillon
                ? "Le brouillon est conservé, annulé."
                : "Communiqué à l'étudiant. L'annulation est définitive."
            }
            max={MOTIF_ANNULATION_MAX}
            submitLabel="Confirmer l'annulation"
            pending={submitting}
            error=""
            onSubmit={(motif) => executer("Demande annulée.", `${base}/annulation`, "POST", { motif })}
            onCancel={() => choisir(null)}
          />
          <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} />
        </>
      )}
    </section>
  );
}
