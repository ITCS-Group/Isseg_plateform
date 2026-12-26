"use client";

import { useState, type FormEvent } from "react";
import type { TexteProjetActe } from "@/lib/types/projets-actes";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { CORPS_MAX, OBJET_PROJET_MAX } from "../_lib/projets-actes";
import { ChampRubrique } from "./ChampRubrique";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Rubrique, objet et texte d'un projet d'acte, à la création ou à la modification (`initial`). */
export function ProjetForm({
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: TexteProjetActe;
  submitLabel: string;
  pending: boolean;
  error: string;
  onSubmit: (texte: TexteProjetActe) => void;
  onCancel?: () => void;
}) {
  const [rubrique, setRubrique] = useState(initial?.rubrique ?? "");
  const [objet, setObjet] = useState(initial?.objet ?? "");
  const [corps, setCorps] = useState(initial?.corps ?? "");

  const texte = { rubrique, objet: objet.trim(), corps };
  const inchange =
    !!initial &&
    texte.rubrique === initial.rubrique &&
    texte.objet === initial.objet &&
    texte.corps === initial.corps;
  const pret = !!rubrique && !!texte.objet && !!corps.trim() && !inchange && !pending;

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (pret) onSubmit(texte);
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 space-y-4">
      <ChampRubrique value={rubrique} onChange={setRubrique} disabled={pending} initiale={initial?.rubrique} />
      <Field label="Objet" htmlFor="objet-projet" required>
        <textarea
          id="objet-projet"
          required
          rows={2}
          maxLength={OBJET_PROJET_MAX}
          value={objet}
          onChange={(e) => setObjet(e.target.value)}
          disabled={pending}
          className={INPUT_CLASS}
        />
      </Field>
      <Field label="Texte" htmlFor="corps-projet" hint="Sans numéro : il est attribué à la signature." required>
        <textarea
          id="corps-projet"
          required
          rows={16}
          maxLength={CORPS_MAX}
          value={corps}
          onChange={(e) => setCorps(e.target.value)}
          disabled={pending}
          className={INPUT_CLASS}
        />
      </Field>
      {error && <ErrorState message={error} />}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending || inchange} className={PRIMARY_BUTTON_CLASS}>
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
