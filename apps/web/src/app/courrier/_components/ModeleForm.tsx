"use client";

import { useState, type FormEvent } from "react";
import { CODE_MAX, codeDepuisLibelle, FORME_CODE } from "@/lib/codes";
import type { ContenuModele } from "@/lib/types/projets-actes";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import {
  CHAMP_OBJET,
  CORPS_MAX,
  LIBELLE_MODELE_MAX,
} from "../_lib/projets-actes";
import { ChampRubrique } from "./ChampRubrique";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Modèle d'acte, à la création (avec son code) ou à la modification (`initial`). */
export function ModeleForm({
  initial,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  initial?: ContenuModele;
  submitLabel: string;
  pending: boolean;
  onSubmit: (contenu: ContenuModele, code: string) => void;
  onCancel: () => void;
}) {
  const [libelle, setLibelle] = useState(initial?.libelle ?? "");
  const [codeSaisi, setCodeSaisi] = useState<string | null>(null);
  const [rubrique, setRubrique] = useState(initial?.rubrique ?? "");
  const [corps, setCorps] = useState(initial?.corps ?? "");

  // Le code suit le nom tant que la personne ne l'a pas changé elle-même.
  const code = codeSaisi ?? codeDepuisLibelle(libelle);
  const contenu = { rubrique, libelle: libelle.trim(), corps };
  const inchange =
    !!initial &&
    contenu.rubrique === initial.rubrique &&
    contenu.libelle === initial.libelle &&
    contenu.corps === initial.corps;
  const pret =
    !!rubrique && !!contenu.libelle && !!corps.trim() && (!!initial || !!code) && !inchange && !pending;

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (pret) onSubmit(contenu, code);
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 space-y-4">
      <Field label="Nom du modèle" htmlFor="libelle-modele" required>
        <input
          id="libelle-modele"
          required
          maxLength={LIBELLE_MODELE_MAX}
          autoComplete="off"
          value={libelle}
          onChange={(e) => setLibelle(e.target.value)}
          disabled={pending}
          className={INPUT_CLASS}
        />
      </Field>
      {!initial && (
        <Field
          label="Code"
          htmlFor="code-modele"
          hint="Proposé d'après le nom. Majuscules, chiffres et « _ ». Il ne se modifie plus ensuite."
          required
        >
          <input
            id="code-modele"
            required
            maxLength={CODE_MAX}
            pattern={FORME_CODE}
            autoComplete="off"
            value={code}
            onChange={(e) => setCodeSaisi(e.target.value.toUpperCase())}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
      )}
      <ChampRubrique value={rubrique} onChange={setRubrique} disabled={pending} initiale={initial?.rubrique} />
      <Field
        label="Texte"
        htmlFor="corps-modele"
        hint={`Écrivez ${CHAMP_OBJET} à l'endroit où l'objet du projet doit apparaître.`}
        required
      >
        <textarea
          id="corps-modele"
          required
          rows={14}
          maxLength={CORPS_MAX}
          value={corps}
          onChange={(e) => setCorps(e.target.value)}
          disabled={pending}
          className={INPUT_CLASS}
        />
      </Field>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending || inchange} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Enregistrement…" : submitLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          Revenir
        </button>
      </div>
    </Formulaire>
  );
}
