"use client";

import { useState } from "react";
import type { Epreuve } from "@/lib/types/feuille-notes";
import type { SessionNotes, TypeEpreuve } from "@/lib/types/notes-etudiant";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { EPREUVE_LABELS } from "@/app/etudiant/_lib/notes";
import { TYPES_SESSION } from "../_lib/saisie";

/** Ajout d'une épreuve au cours — POST /epreuves. À monter avec une `key` par session. */
export function AjoutEpreuve({
  coursClasseId,
  session,
  disabled,
  onAjoutee,
}: {
  coursClasseId: string;
  session: SessionNotes;
  disabled: boolean;
  onAjoutee: (epreuve: Epreuve) => void;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [ouvert, setOuvert] = useState(false);
  const [type, setType] = useState<TypeEpreuve>(TYPES_SESSION[session][0]);

  if (!ouvert) {
    return (
      <button type="button" onClick={() => setOuvert(true)} disabled={disabled} className={SECONDARY_BUTTON_CLASS}>
        Ajouter une épreuve
      </button>
    );
  }

  async function ajouter() {
    const epreuve = await run<Epreuve>("/epreuves", "POST", { coursClasseId, type });
    if (!epreuve) return;
    setOuvert(false);
    onAjoutee(epreuve);
  }

  return (
    <div className="w-full rounded-xl border border-navy/10 bg-page p-3">
      <Field
        label="Type d'épreuve"
        htmlFor="type-epreuve"
        hint="Une épreuve ajoutée par erreur se supprime tant qu'elle ne contient aucune note."
      >
        <select
          id="type-epreuve"
          value={type}
          disabled={submitting}
          onChange={(e) => setType(e.target.value as TypeEpreuve)}
          className={INPUT_CLASS}
        >
          {TYPES_SESSION[session].map((t) => (
            <option key={t} value={t}>
              {EPREUVE_LABELS[t]}
            </option>
          ))}
        </select>
      </Field>
      {error && <ErrorState message={error} />}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={ajouter} disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Ajout…" : "Ajouter l'épreuve"}
        </button>
        <button
          type="button"
          onClick={() => {
            reset();
            setOuvert(false);
          }}
          disabled={submitting}
          className={SECONDARY_BUTTON_CLASS}
        >
          Annuler
        </button>
      </div>
    </div>
  );
}
