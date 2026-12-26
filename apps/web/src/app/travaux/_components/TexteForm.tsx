"use client";

import { useState, type FormEvent } from "react";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Étape qui tient en un texte obligatoire : constat, ouvriers, rapport. */
export function TexteForm({
  id,
  label,
  hint,
  max,
  submitLabel,
  submitting,
  controler,
  onSubmit,
}: {
  id: string;
  label: string;
  hint: string;
  max?: number;
  submitLabel: string;
  submitting: boolean;
  /** Message à afficher si le texte ne peut pas partir. */
  controler?: (texte: string) => string;
  onSubmit: (texte: string) => void;
}) {
  const [texte, setTexte] = useState("");
  const [manque, setManque] = useState("");

  function envoyer(e: FormEvent) {
    e.preventDefault();
    const probleme = controler?.(texte.trim()) ?? "";
    setManque(probleme);
    if (texte.trim() && !probleme && !submitting) onSubmit(texte.trim());
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-3">
      <Field label={label} htmlFor={id} hint={hint} required>
        <textarea
          id={id}
          required
          rows={4}
          maxLength={max}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          disabled={submitting}
          className={INPUT_CLASS}
        />
      </Field>
      {manque && (
        <p className="mt-2 text-sm text-status-red" role="alert">
          {manque}
        </p>
      )}
      <button
        type="submit"
        disabled={submitting}
        className={`${PRIMARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
      >
        {submitting ? "Envoi…" : submitLabel}
      </button>
    </Formulaire>
  );
}
