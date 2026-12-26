"use client";

import { useState, type FormEvent } from "react";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MOTIF_MAX } from "../_lib/notes";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface MotifFormProps {
  id: string;
  label: string;
  hint: string;
  /** Limites de l'API pour ce motif. */
  min?: number;
  max?: number;
  submitLabel: string;
  /** À préciser quand l'action est elle-même une annulation. */
  cancelLabel?: string;
  pending: boolean;
  error: string;
  onSubmit: (motif: string) => void;
  onCancel: () => void;
}

/** Saisie d'un motif obligatoire : contestation de notes présentées, réclamation, retrait d'un sujet. */
export function MotifForm({
  id,
  label,
  hint,
  min = 1,
  max = MOTIF_MAX,
  submitLabel,
  cancelLabel = "Annuler",
  pending,
  error,
  onSubmit,
  onCancel,
}: MotifFormProps) {
  const [motif, setMotif] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (motif.trim().length >= min && !pending) onSubmit(motif.trim());
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-xl border border-navy/10 bg-page p-3">
      <Field label={label} htmlFor={id} hint={hint} required>
        <textarea
          id={id}
          required
          rows={4}
          maxLength={max}
          value={motif}
          onChange={(e) => setMotif(e.target.value)}
          disabled={pending}
          className={INPUT_CLASS}
        />
      </Field>
      {error && <ErrorState message={error} />}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Envoi…" : submitLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          {cancelLabel}
        </button>
      </div>
    </Formulaire>
  );
}
