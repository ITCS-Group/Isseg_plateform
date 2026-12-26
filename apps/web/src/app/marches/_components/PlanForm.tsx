"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import type { PlanPassation } from "@/lib/types/marches";
import { EXERCICE_MAX, EXERCICE_MIN, INTITULE_MAX, OBSERVATIONS_MAX } from "../_lib/plans";
import { Formulaire } from "@/components/formulaire/Formulaire";

export interface ContenuPlan {
  exercice: number;
  intitule: string;
  observations: string | null;
}

/** Création d'un plan, ou modification : l'exercice ne change plus après la création. */
export function PlanForm({
  initial,
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: PlanPassation;
  submitting: boolean;
  error: string;
  onSubmit: (contenu: ContenuPlan) => void;
  onCancel: () => void;
}) {
  const [exercice, setExercice] = useState(String(initial?.exercice ?? new Date().getFullYear()));
  const [intitule, setIntitule] = useState(initial?.intitule ?? "");
  const [observations, setObservations] = useState(initial?.observations ?? "");
  const [manque, setManque] = useState("");

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    setManque(intitule.trim() ? "" : "Indiquez l'intitulé du plan.");
    if (!intitule.trim() || submitting) return;
    onSubmit({
      exercice: Number(exercice),
      intitule: intitule.trim(),
      observations: observations.trim() || null,
    });
  }

  return (
    <Formulaire onSubmit={enregistrer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="min-w-0 space-y-4">
        {!initial && (
          <Field label="Exercice" htmlFor="exercice" required hint="Un seul plan par année de budget.">
            <input
              id="exercice"
              type="number"
              required
              min={EXERCICE_MIN}
              max={EXERCICE_MAX}
              value={exercice}
              onChange={(e) => setExercice(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        )}
        <Field label="Intitulé" htmlFor="intitule" required>
          <input
            id="intitule"
            required
            maxLength={INTITULE_MAX}
            value={intitule}
            onChange={(e) => setIntitule(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Observations" htmlFor="observations">
          <textarea
            id="observations"
            rows={3}
            maxLength={OBSERVATIONS_MAX}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      <FormFooter
        validationError={manque}
        apiError={error}
        submitting={submitting}
        submitLabel={initial ? "Enregistrer" : "Créer le plan"}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
