"use client";

import { useState, type FormEvent } from "react";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import type { ContenuLocal, Local, TypeLocal } from "@/lib/types/locaux";
import { CAPACITE_MAX, CODE_LOCAL_PATTERN, TYPE_LOCAL_LABELS, TYPES_LOCAL } from "../_lib/locaux";
import { FormFooter } from "./FormFooter";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Formulaire d'un local (création et modification), miroir de CreateLocalDto / UpdateLocalDto. */
export function LocalForm({
  initial,
  submitLabel,
  submitting,
  apiError,
  onSubmit,
  onCancel,
}: {
  initial?: Local;
  submitLabel: string;
  submitting: boolean;
  apiError?: string;
  onSubmit: (values: ContenuLocal) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(initial?.code ?? "");
  const [batiment, setBatiment] = useState(initial?.batiment ?? "");
  const [libelle, setLibelle] = useState(initial?.libelle ?? "");
  const [type, setType] = useState<TypeLocal | "">(initial?.type ?? "");
  const [capacite, setCapacite] = useState(initial?.capacite?.toString() ?? "");
  const [enChantier, setEnChantier] = useState(initial?.enChantier ?? false);
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!type || !batiment.trim() || !libelle.trim()) {
      setValidationError("Le code, le bâtiment, le libellé et le type sont obligatoires.");
      return;
    }
    setValidationError("");
    onSubmit({
      code: code.trim(),
      batiment: batiment.trim(),
      libelle: libelle.trim(),
      type,
      capacite: capacite === "" ? null : Number(capacite),
      enChantier,
    });
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <Field label="Code" htmlFor="code" required hint="Ex. B1-S101. MAJUSCULES, chiffres, « - », « _ » ou « . ».">
          <input
            id="code"
            required
            maxLength={30}
            pattern={CODE_LOCAL_PATTERN}
            title="Lettres majuscules, chiffres, « - », « _ » ou « . »"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            autoComplete="off"
            className={`${INPUT_CLASS} font-mono`}
          />
        </Field>
        <Field label="Libellé" htmlFor="libelle" required>
          <input
            id="libelle"
            required
            maxLength={150}
            value={libelle}
            onChange={(e) => setLibelle(e.target.value)}
            placeholder="Salle 101"
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Bâtiment"
          htmlFor="batiment"
          required
          hint="Écrivez-le toujours de la même façon : la liste est rangée par bâtiment."
        >
          <input
            id="batiment"
            required
            maxLength={100}
            value={batiment}
            onChange={(e) => setBatiment(e.target.value)}
            placeholder="Bâtiment B1"
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Type" htmlFor="type" required>
          <select
            id="type"
            required
            value={type}
            onChange={(e) => setType(e.target.value as TypeLocal)}
            className={INPUT_CLASS}
          >
            <option value="" disabled>
              Choisir…
            </option>
            {TYPES_LOCAL.map((t) => (
              <option key={t} value={t}>
                {TYPE_LOCAL_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Nombre de places" htmlFor="capacite" hint="Laissez vide s'il est inconnu ou sans objet.">
          <input
            id="capacite"
            type="number"
            min={0}
            max={CAPACITE_MAX}
            step={1}
            value={capacite}
            onChange={(e) => setCapacite(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm font-medium text-navy lg:pt-7">
          <input
            type="checkbox"
            checked={enChantier}
            onChange={(e) => setEnChantier(e.target.checked)}
            className="h-4 w-4"
          />
          En travaux, indisponible pour le moment
        </label>
      </fieldset>
      <FormFooter
        validationError={validationError}
        apiError={apiError}
        submitting={submitting}
        submitLabel={submitLabel}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
