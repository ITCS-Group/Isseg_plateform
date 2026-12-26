"use client";

import { useState, type FormEvent } from "react";
import type { PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { DepartementPicker } from "@/app/admin/referentiels/_components/Pickers";
import { CODE_HINT, CODE_PATTERN } from "@/app/admin/referentiels/_lib/referentiels";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import type { CreateSectionBody, SectionAcademique } from "@/lib/types/sections";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

interface SectionFormProps {
  /** Section existante (modification) ; absente en création. */
  initial?: SectionAcademique;
  submitLabel: string;
  submitting: boolean;
  apiError?: string;
  onSubmit: (values: CreateSectionBody) => void;
  onCancel: () => void;
}

/** Formulaire d'une section, création et modification. Le chef se désigne sur la fiche. */
export function SectionForm({ initial, submitLabel, submitting, apiError, onSubmit, onCancel }: SectionFormProps) {
  const [code, setCode] = useState(initial?.code ?? "");
  const [libelle, setLibelle] = useState(initial?.libelle ?? "");
  const [operationnelle, setOperationnelle] = useState(initial?.operationnelle ?? true);
  const [departement, setDepartement] = useState<PickerOption | null>(
    initial
      ? { id: initial.departement.id, primary: initial.departement.code, secondary: initial.departement.nom }
      : null,
  );
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!code.trim() || !libelle.trim() || !departement) {
      setValidationError("Le code, le libellé et le département sont obligatoires.");
      return;
    }
    setValidationError("");
    onSubmit({ code: code.trim(), libelle: libelle.trim(), departementId: departement.id, operationnelle });
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <legend className="sr-only">Informations de la section</legend>
        <Exigence pour="departement" manque={!departement} message="Choisissez le département de la section." />
        <Field label="Code" htmlFor="code" required hint={CODE_HINT}>
          <input
            id="code"
            required
            maxLength={30}
            pattern={CODE_PATTERN}
            title="Lettres majuscules, chiffres, « - » ou « _ »"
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
            className={INPUT_CLASS}
          />
        </Field>
        <div className="min-w-0 lg:col-span-2">
          <Field
            label="Département"
            htmlFor="departement"
            required
            hint={initial ? "Ne peut plus changer dès qu'une filière est rattachée à la section." : undefined}
          >
            <DepartementPicker
              id="departement"
              value={departement}
              onChange={setDepartement}
              emptyLabel="Aucun département choisi"
              disabled={submitting}
            />
          </Field>
        </div>
        <label className="flex items-start gap-2 text-sm text-navy lg:col-span-2">
          <input
            type="checkbox"
            checked={operationnelle}
            onChange={(e) => setOperationnelle(e.target.checked)}
            className="mt-0.5 h-4 w-4 flex-shrink-0 accent-navy"
          />
          <span>
            Section en fonctionnement
            <span className="block text-xs text-navy/50">
              Décochez si elle est seulement prévue. C&rsquo;est une indication : elle ne change aucun accès.
            </span>
          </span>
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
