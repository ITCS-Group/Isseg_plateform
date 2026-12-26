"use client";

import { useState, type FormEvent } from "react";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { CO_ENCADRANT_MAX, MOTIF_MEMOIRE_MAX } from "../_lib/memoires";
import { ChoixPersonnel, type PersonneChoisie } from "./ChoixPersonnel";
import { Formulaire } from "@/components/formulaire/Formulaire";

export interface Encadrement {
  encadrantId: string;
  coEncadrant?: string;
  motif?: string;
}

/** Désignation de l'encadrant : à la validation du sujet, ou pour en changer (`avecMotif`). */
export function EncadrementForm({
  encadrant: initial = null,
  coEncadrant: coInitial = "",
  avecMotif = false,
  hint,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  encadrant?: PersonneChoisie | null;
  coEncadrant?: string;
  avecMotif?: boolean;
  hint: string;
  submitLabel: string;
  pending: boolean;
  onSubmit: (encadrement: Encadrement) => void;
  onCancel: () => void;
}) {
  const [encadrant, setEncadrant] = useState(initial);
  const [coEncadrant, setCoEncadrant] = useState(coInitial);
  const [motif, setMotif] = useState("");

  const change = encadrant?.id !== initial?.id || coEncadrant.trim() !== coInitial;
  const pret = !!encadrant && change && (!avecMotif || motif.trim() !== "") && !pending;

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (!pret) return;
    onSubmit({
      encadrantId: encadrant.id,
      ...(coEncadrant.trim() ? { coEncadrant: coEncadrant.trim() } : {}),
      ...(avecMotif ? { motif: motif.trim() } : {}),
    });
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 space-y-4 rounded-xl border border-navy/10 bg-page p-3">
      <p className="text-sm text-navy">{hint}</p>
      <ChoixPersonnel
        id="encadrant"
        label="Encadrant"
        value={encadrant}
        onChange={setEncadrant}
        disabled={pending}
        required
      />
      <Field
        label="Co-encadrant extérieur (facultatif)"
        htmlFor="co-encadrant"
        hint="Nom et organisme, s'il n'est pas de l'ISSEG."
      >
        <input
          id="co-encadrant"
          type="text"
          maxLength={CO_ENCADRANT_MAX}
          value={coEncadrant}
          disabled={pending}
          onChange={(e) => setCoEncadrant(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
      {avecMotif && (
        <Field label="Motif du changement" htmlFor="motif-encadrement" hint="Conservé dans l'historique, que l'étudiant lit." required>
          <textarea
            id="motif-encadrement"
            required
            rows={3}
            maxLength={MOTIF_MEMOIRE_MAX}
            value={motif}
            disabled={pending}
            onChange={(e) => setMotif(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending || !change} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Envoi…" : submitLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          Revenir
        </button>
      </div>
    </Formulaire>
  );
}
