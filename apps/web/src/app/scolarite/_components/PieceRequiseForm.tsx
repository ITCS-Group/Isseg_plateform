"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { FilierePicker } from "@/app/admin/referentiels/_components/Pickers";
import type { PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { changedFields } from "@/app/admin/referentiels/_lib/referentiels";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { CODE_MAX, codeDepuisLibelle, FORME_CODE } from "@/lib/codes";
import {
  DESCRIPTION_MAX,
  EXEMPLAIRES_MAX,
  LIBELLE_MAX,
  ORDRE_MAX,
  SOURCE_MAX,
  type ContenuPiece,
} from "../_lib/pieces-requises";
import { Formulaire } from "@/components/formulaire/Formulaire";

function Case({
  name,
  checked,
  onChange,
  disabled,
  label,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex items-start gap-2 text-sm text-navy">
      <input
        type="checkbox"
        name={name}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
        className="mt-0.5 h-4 w-4 flex-shrink-0 accent-navy"
      />
      <span className="min-w-0">
        {label}
        <span className="block text-xs text-navy/60">{children}</span>
      </span>
    </label>
  );
}

/** Pièce à fournir, à la création (avec son code et sa filière) ou à la modification (`initial`). */
export function PieceRequiseForm({
  initial,
  ordrePropose = 0,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  initial?: ContenuPiece;
  ordrePropose?: number;
  submitLabel: string;
  pending: boolean;
  /** Reçoit tous les champs à la création, les seuls champs changés à la modification. */
  onSubmit: (contenu: Partial<ContenuPiece>, creation: { code: string; filiereId: string | null }) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [libelle, setLibelle] = useState(initial?.libelle ?? "");
  const [codeSaisi, setCodeSaisi] = useState<string | null>(null);
  const [filiere, setFiliere] = useState<PickerOption | null>(null);
  const [exemplaires, setExemplaires] = useState(String(initial?.nombreExemplaires ?? 1));
  const [ordre, setOrdre] = useState(String(initial?.ordre ?? ordrePropose));
  const [description, setDescription] = useState(initial?.description ?? "");
  const [source, setSource] = useState(initial?.source ?? "");
  const [obligatoire, setObligatoire] = useState(initial?.obligatoire ?? true);
  const [fichierExige, setFichierExige] = useState(initial?.fichierExige ?? false);

  // Le code suit le nom tant que la personne ne l'a pas changé elle-même.
  const code = codeSaisi ?? codeDepuisLibelle(libelle);
  const contenu: ContenuPiece = {
    libelle: libelle.trim(),
    description: description.trim() || null,
    obligatoire,
    fichierExige,
    nombreExemplaires: Number(exemplaires),
    ordre: Number(ordre),
    source: source.trim() || null,
  };
  const envoi = initial ? changedFields<ContenuPiece>(initial, contenu) : contenu;
  const pret =
    !!contenu.libelle &&
    exemplaires !== "" &&
    ordre !== "" &&
    (initial ? Object.keys(envoi).length > 0 : !!code) &&
    !pending;

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (pret) onSubmit(envoi, { code, filiereId: filiere?.id ?? null });
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
      <Field label="Nom de la pièce" htmlFor={`${id}-libelle`} required wide={!!initial}>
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
        <>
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
          <Field
            label="Filière concernée"
            htmlFor={`${id}-filiere`}
            hint="Sans choix, la pièce est demandée dans toutes les filières. Ce choix ne se modifie plus ensuite."
            wide
          >
            <FilierePicker
              id={`${id}-filiere`}
              value={filiere}
              onChange={setFiliere}
              emptyLabel="Toutes les filières"
              allowClear
              disabled={pending}
            />
          </Field>
        </>
      )}
      <Field label="Nombre d'exemplaires" htmlFor={`${id}-exemplaires`} required>
        <input
          id={`${id}-exemplaires`}
          name="exemplaires"
          type="number"
          required
          min={1}
          max={EXEMPLAIRES_MAX}
          step={1}
          value={exemplaires}
          onChange={(e) => setExemplaires(e.target.value)}
          disabled={pending}
          className={INPUT_CLASS}
        />
      </Field>
      <Field
        label="Rang dans la liste"
        htmlFor={`${id}-ordre`}
        hint="Les plus petits rangs viennent en premier."
        required
      >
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
      <Field label="Précisions" htmlFor={`${id}-description`} hint="Affichées à l'agent qui contrôle le dossier." wide>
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
      <Field label="Texte de référence" htmlFor={`${id}-source`} hint="Ex. Note n° 24/017 du 12/10/2024." wide>
        <input
          id={`${id}-source`}
          name="source"
          maxLength={SOURCE_MAX}
          autoComplete="off"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          disabled={pending}
          className={INPUT_CLASS}
        />
      </Field>
      <Case
        name="obligatoire"
        label="Pièce obligatoire"
        checked={obligatoire}
        onChange={setObligatoire}
        disabled={pending}
      >
        Sans elle, un dossier ne peut être ni soumis ni inscrit, y compris ceux déjà en cours.
      </Case>
      <Case
        name="fichierExige"
        label="Scan exigé"
        checked={fichierExige}
        onChange={setFichierExige}
        disabled={pending}
      >
        L&apos;agent joint un scan pour constater la pièce. Sinon, le scan reste facultatif.
      </Case>
      <div className="col-span-full flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending || Object.keys(envoi).length === 0} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Enregistrement…" : submitLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          Revenir
        </button>
      </div>
    </Formulaire>
  );
}
