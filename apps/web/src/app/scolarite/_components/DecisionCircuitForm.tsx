"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { DecisionCircuit, InstanceCircuit } from "@/lib/types/conges-scolarite";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { COMMENTAIRE_DECISION_MAX, DECISION_LABELS } from "../_lib/conges";
import { ErreurAction } from "./ErreurAction";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface DecisionCircuitFormProps {
  instance: InstanceCircuit;
  label: string;
  /** Issue favorable, puis défavorable : l'API exige un commentaire pour la seconde. */
  choix: readonly [DecisionCircuit, DecisionCircuit];
  /** Qui lit le commentaire. */
  hint: string;
  submitLabel: string;
  onDone: (instance: InstanceCircuit) => void;
  onRefresh: () => void;
  refreshing: boolean;
}

/** Avis ou décision sur l'étape en cours d'un circuit — POST /circuits/instances/:id/decisions. */
export function DecisionCircuitForm({
  instance,
  label,
  choix,
  hint,
  submitLabel,
  onDone,
  onRefresh,
  refreshing,
}: DecisionCircuitFormProps) {
  const { submitting, error, run, reset } = useSubmit();
  const [decision, setDecision] = useState<DecisionCircuit | "">("");
  const [commentaire, setCommentaire] = useState("");
  const commentaireRequis = decision === choix[1];
  const complet = !!decision && (!commentaireRequis || !!commentaire.trim());

  // Une autre version de l'instruction rend caduc le refus affiché.
  useEffect(() => reset(), [instance.version, reset]);

  async function decider(e: FormEvent) {
    e.preventDefault();
    if (!complet || submitting) return;
    const resultat = await run<InstanceCircuit>(`/circuits/instances/${instance.id}/decisions`, "POST", {
      version: instance.version,
      decision,
      ...(commentaire.trim() ? { commentaire: commentaire.trim() } : {}),
    });
    if (resultat) onDone(resultat);
  }

  return (
    <Formulaire onSubmit={decider} className="mt-3">
      <fieldset disabled={submitting}>
        <legend className="text-sm font-medium text-navy">
          {label}
          <span className="text-status-red"> *</span>
        </legend>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:gap-6">
          {choix.map((valeur) => (
            <label key={valeur} className="flex items-center gap-2 text-sm text-navy">
              <input
                type="radio"
                name="decision"
                required
                value={valeur}
                checked={decision === valeur}
                onChange={() => setDecision(valeur)}
                className="h-4 w-4 accent-navy"
              />
              {DECISION_LABELS[valeur]}
            </label>
          ))}
        </div>
        <div className="mt-4">
          <Field
            label="Commentaire"
            htmlFor="commentaire-decision"
            hint={`${commentaireRequis ? "Obligatoire pour ce choix" : "Facultatif"}, ${hint}`}
            required={commentaireRequis}
          >
            <textarea
              id="commentaire-decision"
              rows={3}
              required={commentaireRequis}
              maxLength={COMMENTAIRE_DECISION_MAX}
              value={commentaire}
              onChange={(e) => setCommentaire(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
      </fieldset>
      <button type="submit" disabled={submitting} className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}>
        {submitting ? "Envoi…" : submitLabel}
      </button>
      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} />
    </Formulaire>
  );
}
