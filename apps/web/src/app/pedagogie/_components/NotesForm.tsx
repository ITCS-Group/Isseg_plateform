"use client";

import { useState, type FormEvent } from "react";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";
import type { CandidatureDetail } from "@/lib/types/admission-master";
import { FORME_NOTE, FORME_NOTE_AIDE, formatNote, lireNote } from "../_lib/admission-master";

const EPREUVES = [
  { cle: "noteEcrit", label: "Note de l'écrit, sur 10" },
  { cle: "noteOral", label: "Note de l'oral, sur 10" },
] as const;

/** Notes des tests. L'une peut précéder l'autre ; une note déjà saisie se corrige mais ne s'efface pas. */
export function NotesForm({
  candidature: c,
  poidsEcrit,
  pending,
  onSubmit,
  onCancel,
}: {
  candidature: CandidatureDetail;
  poidsEcrit: number;
  pending: boolean;
  onSubmit: (notes: { noteEcrit?: number; noteOral?: number }) => void;
  onCancel: () => void;
}) {
  const [notes, setNotes] = useState({
    noteEcrit: c.noteEcrit === null ? "" : formatNote(c.noteEcrit),
    noteOral: c.noteOral === null ? "" : formatNote(c.noteOral),
  });

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    onSubmit({
      ...(notes.noteEcrit.trim() && { noteEcrit: lireNote(notes.noteEcrit) }),
      ...(notes.noteOral.trim() && { noteOral: lireNote(notes.noteOral) }),
    });
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 rounded-xl border border-navy/10 bg-page p-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {EPREUVES.map(({ cle, label }) => (
          <Field key={cle} label={label} htmlFor={cle} required={c[cle] !== null}>
            <input
              id={cle}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              pattern={FORME_NOTE}
              title={FORME_NOTE_AIDE}
              required={c[cle] !== null}
              value={notes[cle]}
              onChange={(e) => setNotes((n) => ({ ...n, [cle]: e.target.value }))}
              disabled={pending}
              className={INPUT_CLASS}
            />
          </Field>
        ))}
      </div>
      <Exigence
        pour="noteEcrit"
        manque={!notes.noteEcrit.trim() && !notes.noteOral.trim()}
        message="Saisissez au moins une note."
      />
      <p className="mt-2 text-xs text-navy/60">
        L&rsquo;écrit compte pour {poidsEcrit} % de la moyenne, l&rsquo;oral pour {100 - poidsEcrit} %. Les notes se
        corrigent jusqu&rsquo;à la décision.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Envoi…" : "Enregistrer les notes"}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
      </div>
    </Formulaire>
  );
}
