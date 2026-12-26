"use client";

import { useState, type FormEvent } from "react";
import type { SujetMemoire } from "@/lib/types/memoires";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { ENCADRANT_SOUHAITE_MAX, PROBLEMATIQUE_MAX, SUJET_MAX, SUJET_MIN } from "../_lib/memoire";
import { SujetsProches } from "./SujetsProches";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface SujetFormProps {
  initial?: { sujet: string; problematique: string | null; encadrantSouhaite: string | null };
  submitLabel: string;
  pending: boolean;
  error: string;
  onSubmit: (sujet: SujetMemoire) => void;
  onCancel?: () => void;
}

/** Sujet, problématique et encadrant souhaité : proposition ou correction. */
export function SujetForm({ initial, submitLabel, pending, error, onSubmit, onCancel }: SujetFormProps) {
  const [sujet, setSujet] = useState(initial?.sujet ?? "");
  const [problematique, setProblematique] = useState(initial?.problematique ?? "");
  const [encadrant, setEncadrant] = useState(initial?.encadrantSouhaite ?? "");
  // Même mise en forme que l'API, qui compte les caractères ensuite.
  const sujetNet = sujet.trim().replace(/\s+/g, " ");
  const valide = sujetNet.length >= SUJET_MIN;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!valide || pending) return;
    onSubmit({
      sujet: sujetNet,
      ...(problematique.trim() ? { problematique: problematique.trim() } : {}),
      ...(encadrant.trim() ? { encadrantSouhaite: encadrant.trim() } : {}),
    });
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <div className="grid grid-cols-1 gap-4">
        <Field
          label="Sujet"
          htmlFor="sujet-memoire"
          hint={`De ${SUJET_MIN} à ${SUJET_MAX} caractères.`}
          required
        >
          <textarea
            id="sujet-memoire"
            required
            rows={3}
            minLength={SUJET_MIN}
            maxLength={SUJET_MAX}
            value={sujet}
            onChange={(e) => setSujet(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        <SujetsProches sujet={sujetNet} valide={valide && !pending} sujetActuel={initial?.sujet} />
        <Field label="Problématique" htmlFor="problematique-memoire" hint="Facultatif : la question à laquelle vous voulez répondre.">
          <textarea
            id="problematique-memoire"
            rows={6}
            maxLength={PROBLEMATIQUE_MAX}
            value={problematique}
            onChange={(e) => setProblematique(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Encadrant souhaité"
          htmlFor="encadrant-memoire"
          hint="Facultatif : un souhait. L'encadrant est désigné à la validation du sujet."
        >
          <input
            id="encadrant-memoire"
            maxLength={ENCADRANT_SOUHAITE_MAX}
            value={encadrant}
            onChange={(e) => setEncadrant(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      {error && <ErrorState message={error} />}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Envoi…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
            Annuler
          </button>
        )}
      </div>
    </Formulaire>
  );
}
