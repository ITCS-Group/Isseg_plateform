"use client";

import { useState, type FormEvent } from "react";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import type { ContenuOrdreRecettes, OrigineRecette } from "@/lib/types/recettes";
import { lireMontant, montantSaisi } from "../_lib/engagements";
import { LIMITES_RECETTE as L, ORIGINE_LABELS, ORIGINES } from "../_lib/recettes";
import { MontantField } from "./MontantField";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Contenu d'un ordre de recettes, à la création ou tant qu'il est en brouillon. */
export function OrdreRecettesForm({
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: ContenuOrdreRecettes;
  submitLabel: string;
  pending: boolean;
  error: string;
  onSubmit: (contenu: ContenuOrdreRecettes) => void;
  onCancel?: () => void;
}) {
  const [objet, setObjet] = useState(initial?.objet ?? "");
  const [origine, setOrigine] = useState<OrigineRecette | "">(initial?.origine ?? "");
  const [debiteur, setDebiteur] = useState(initial?.debiteur ?? "");
  const [saisieMontant, setSaisieMontant] = useState(initial ? montantSaisi(initial.montant) : "");
  const [exercice, setExercice] = useState(String(initial?.exercice ?? new Date().getFullYear()));
  const [imputation, setImputation] = useState(initial?.imputationBudgetaire ?? "");
  const [observations, setObservations] = useState(initial?.observations ?? "");

  const montant = lireMontant(saisieMontant);

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (!origine || !montant || pending) return;
    onSubmit({
      objet: objet.trim(),
      origine,
      debiteur: debiteur.trim() || null,
      montant,
      exercice: Number(exercice),
      imputationBudgetaire: imputation.trim() || null,
      observations: observations.trim() || null,
    });
  }

  return (
    <Formulaire onSubmit={enregistrer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={pending} className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <Field label="Objet de la recette" htmlFor="objet" required wide>
          <textarea
            id="objet"
            required
            rows={2}
            maxLength={L.objet}
            value={objet}
            onChange={(e) => setObjet(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Origine"
          htmlFor="origine"
          required
          hint="Pas les frais d'inscription : ils se paient sur parcoursupguinee.org."
        >
          <select
            id="origine"
            required
            value={origine}
            onChange={(e) => setOrigine(e.target.value as OrigineRecette)}
            className={INPUT_CLASS}
          >
            <option value="">Choisir…</option>
            {ORIGINES.map((o) => (
              <option key={o} value={o}>
                {ORIGINE_LABELS[o]}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Partie versante"
          htmlFor="debiteur"
          required={origine === "AUTRE"}
          hint={origine === "AUTRE" ? "Qui doit verser cette recette." : "Facultatif pour une subvention."}
        >
          <input
            id="debiteur"
            required={origine === "AUTRE"}
            maxLength={L.debiteur}
            autoComplete="off"
            value={debiteur}
            onChange={(e) => setDebiteur(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <MontantField id="montant" label="Montant (GNF)" value={saisieMontant} onChange={setSaisieMontant} />
        <Field label="Exercice" htmlFor="exercice" required hint="Année du budget.">
          <input
            id="exercice"
            type="number"
            required
            min={L.exerciceMin}
            max={L.exerciceMax}
            value={exercice}
            onChange={(e) => setExercice(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Imputation budgétaire" htmlFor="imputation" hint="Ligne du budget, si elle est connue." wide>
          <input
            id="imputation"
            maxLength={L.imputation}
            autoComplete="off"
            value={imputation}
            onChange={(e) => setImputation(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Observations" htmlFor="observations" wide>
          <textarea
            id="observations"
            rows={3}
            maxLength={L.observations}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      {error && <ErrorState message={error} />}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Enregistrement…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
            Revenir
          </button>
        )}
      </div>
    </Formulaire>
  );
}
