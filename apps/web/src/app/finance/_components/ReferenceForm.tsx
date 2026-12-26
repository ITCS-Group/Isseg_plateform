"use client";

import { useId, useState, type FormEvent } from "react";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { CODE_MAX, codeDepuisLibelle, FORME_CODE } from "@/lib/codes";
import { champsChanges, type ContenuReference } from "../_lib/types-depense";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Miroirs des limites de CreerTypeDepenseDto et CreerPieceExigeeDto (API). */
const LIBELLE_MAX = 200;
const DESCRIPTION_MAX = 1000;
const ORDRE_MAX = 9999;

/** Type de dépense ou pièce exigée, à la création (avec son code) ou à la modification (`initial`). */
export function ReferenceForm({
  piece = false,
  initial,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  /** Pièce exigée : demande en plus si elle est obligatoire. */
  piece?: boolean;
  initial?: ContenuReference;
  submitLabel: string;
  pending: boolean;
  onSubmit: (contenu: ContenuReference, code: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [libelle, setLibelle] = useState(initial?.libelle ?? "");
  const [codeSaisi, setCodeSaisi] = useState<string | null>(null);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [ordre, setOrdre] = useState(String(initial?.ordre ?? 0));
  const [obligatoire, setObligatoire] = useState(initial?.obligatoire ?? true);

  // Le code suit le nom tant que la personne ne l'a pas changé elle-même.
  const code = codeSaisi ?? codeDepuisLibelle(libelle);
  const contenu: ContenuReference = {
    libelle: libelle.trim(),
    description: description.trim() || null,
    ordre: Number(ordre),
    ...(piece ? { obligatoire } : {}),
  };
  const change = !initial || Object.keys(champsChanges(initial, contenu)).length > 0;
  const pret = !!contenu.libelle && ordre !== "" && (!!initial || !!code) && change && !pending;

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (pret) onSubmit(contenu, code);
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
      <Field label={piece ? "Nom de la pièce" : "Nom du type"} htmlFor={`${id}-libelle`} required>
        <input
          id={`${id}-libelle`}
          name="libelle"
          required
          maxLength={LIBELLE_MAX}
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
          htmlFor={`${id}-code`}
          hint="Proposé d'après le nom. Majuscules, chiffres et « _ ». Il ne se modifie plus ensuite."
          required
        >
          <input
            id={`${id}-code`}
            name="code"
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
      <Field label="Rang dans la liste" htmlFor={`${id}-ordre`} hint="Les plus petits rangs viennent en premier.">
        <input
          id={`${id}-ordre`}
          name="ordre"
          type="number"
          required
          min={0}
          max={ORDRE_MAX}
          step={1}
          value={ordre}
          onChange={(e) => setOrdre(e.target.value)}
          disabled={pending}
          className={INPUT_CLASS}
        />
      </Field>
      <div className="lg:col-span-2">
        <Field label="Précisions" htmlFor={`${id}-description`}>
          <textarea
            id={`${id}-description`}
            name="description"
            rows={2}
            maxLength={DESCRIPTION_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      {piece && (
        <label className="flex items-start gap-2 text-sm text-navy lg:col-span-2">
          <input
            type="checkbox"
            name="obligatoire"
            checked={obligatoire}
            onChange={(e) => setObligatoire(e.target.checked)}
            disabled={pending}
            className="mt-0.5 h-4 w-4 flex-shrink-0 accent-navy"
          />
          <span>
            Pièce obligatoire
            <span className="block text-xs text-navy/60">
              Sans elle, aucun dossier de ce type ne peut être transmis, y compris ceux déjà en préparation.
            </span>
          </span>
        </label>
      )}
      <div className="flex flex-col gap-2 sm:flex-row lg:col-span-2">
        <button type="submit" disabled={pending || !change} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Enregistrement…" : submitLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          Revenir
        </button>
      </div>
    </Formulaire>
  );
}
