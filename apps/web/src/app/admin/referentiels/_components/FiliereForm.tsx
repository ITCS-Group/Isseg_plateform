"use client";

import { useState, type FormEvent } from "react";
import type { FiliereResponseDto } from "@/lib/types/referentiels";
import type { SectionAcademique } from "@/lib/types/sections";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { CODE_HINT, CODE_PATTERN } from "../_lib/referentiels";
import type { PickerOption } from "./EntityPicker";
import { FormFooter } from "./FormFooter";
import { DepartementPicker, SectionPicker, sectionOption } from "./Pickers";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Valeurs saisies : chaîne vide / `null` = champ facultatif non renseigné. */
export interface FiliereFormValues {
  code: string;
  nom: string;
  description: string;
  departementId: string | null;
  sectionId: string | null;
}

interface FiliereFormProps {
  /** Filière existante (modification) ; absente en création. */
  initial?: FiliereResponseDto;
  /** Section actuelle de `initial`, dont l'API ne renvoie que l'identifiant. */
  initialSection?: SectionAcademique | null;
  submitLabel: string;
  submitting: boolean;
  apiError?: string;
  onSubmit: (values: FiliereFormValues) => void;
  onCancel?: () => void;
}

/**
 * Formulaire filière (création et modification), miroir de CreateFiliereDto /
 * UpdateFiliereDto. Le département de rattachement est facultatif et choisi
 * dans un sélecteur paginé alimenté par GET /departements.
 */
export function FiliereForm({
  initial,
  initialSection,
  submitLabel,
  submitting,
  apiError,
  onSubmit,
  onCancel,
}: FiliereFormProps) {
  const [code, setCode] = useState(initial?.code ?? "");
  const [nom, setNom] = useState(initial?.nom ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [departement, setDepartement] = useState<PickerOption | null>(
    initial?.departementId && initial.departement
      ? { id: initial.departementId, primary: initial.departement.code, secondary: initial.departement.nom }
      : null,
  );
  const [section, setSection] = useState<PickerOption | null>(initialSection ? sectionOption(initialSection) : null);
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError("");
    const values: FiliereFormValues = {
      code: code.trim(),
      nom: nom.trim(),
      description: description.trim(),
      departementId: departement?.id ?? null,
      sectionId: section?.id ?? null,
    };
    if (!values.code || !values.nom) {
      setValidationError("Le code et le nom sont obligatoires.");
      return;
    }
    onSubmit(values);
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <legend className="sr-only">Informations de la filière</legend>

        <Field label="Code" htmlFor="code" required hint={`Ex. SEDU-LIC. ${CODE_HINT}`}>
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
        <Field label="Nom" htmlFor="nom" required>
          <input
            id="nom"
            required
            maxLength={150}
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            placeholder="Licence en Sciences de l'Éducation"
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Département de rattachement"
          htmlFor="departement"
          wide
          hint="Facultatif. Une filière peut rester sans département."
        >
          <DepartementPicker
            id="departement"
            value={departement}
            onChange={(choix) => {
              // Une section appartient à un seul département.
              if (choix?.id !== departement?.id) setSection(null);
              setDepartement(choix);
            }}
            emptyLabel="Aucun département"
            allowClear
            clearLabel="Détacher"
            disabled={submitting}
          />
        </Field>
        <Field
          label="Section"
          htmlFor="section"
          wide
          hint="Facultatif. Le chef de la section valide les notes de la filière."
        >
          {departement ? (
            <SectionPicker
              key={departement.id}
              id="section"
              departementId={departement.id}
              value={section}
              onChange={setSection}
              emptyLabel="Aucune section"
              allowClear
              clearLabel="Détacher"
              disabled={submitting}
            />
          ) : (
            <p id="section" className="mt-1 text-sm text-navy/60">
              Choisissez d&rsquo;abord un département.
            </p>
          )}
        </Field>
        <Field label="Description" htmlFor="description" wide hint="Facultatif.">
          <textarea
            id="description"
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
