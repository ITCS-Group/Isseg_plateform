"use client";

import { useState, type FormEvent } from "react";
import type { CreateDepartementBody, DepartementResponseDto } from "@/lib/types/referentiels";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { CODE_HINT, CODE_PATTERN } from "../_lib/referentiels";
import { FormFooter } from "./FormFooter";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface DepartementFormProps {
  /** Département existant (modification) ; absent en création. */
  initial?: DepartementResponseDto;
  submitLabel: string;
  submitting: boolean;
  apiError?: string;
  onSubmit: (values: CreateDepartementBody) => void;
  onCancel?: () => void;
}

/**
 * Formulaire département (création et modification), miroir de
 * CreateDepartementDto / UpdateDepartementDto. Le directeur (`directeurId`)
 * se désigne sur la fiche (DirecteurDepartement).
 * Le backend reste seul juge (unicité du code).
 */
export function DepartementForm({ initial, submitLabel, submitting, apiError, onSubmit, onCancel }: DepartementFormProps) {
  const [code, setCode] = useState(initial?.code ?? "");
  const [nom, setNom] = useState(initial?.nom ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError("");
    const values: CreateDepartementBody = {
      code: code.trim(),
      nom: nom.trim(),
      description: description.trim(),
    };
    if (!values.code || !values.nom || !values.description) {
      setValidationError("Le code, le nom et la description sont obligatoires.");
      return;
    }
    onSubmit(values);
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <legend className="sr-only">Informations du département</legend>

        <Field label="Code" htmlFor="code" required hint={`Ex. SEDU. ${CODE_HINT}`}>
          <input
            id="code"
            required
            maxLength={20}
            pattern={CODE_PATTERN}
            title="Lettres majuscules, chiffres, « - » ou « _ »"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            autoComplete="off"
            className={`${INPUT_CLASS} font-mono`}
          />
        </Field>
        <Field label="Nom" htmlFor="nom" required>
          <input
            id="nom"
            required
            maxLength={150}
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            placeholder="Sciences de l'Éducation"
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Description" htmlFor="description" required wide>
          <textarea
            id="description"
            required
            maxLength={1000}
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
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
