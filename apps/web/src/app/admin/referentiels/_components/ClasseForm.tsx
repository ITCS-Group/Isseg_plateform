"use client";

import { useState, type FormEvent } from "react";
import type { ClasseResponseDto, CreateClasseBody } from "@/lib/types/referentiels";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { CODE_HINT, CODE_PATTERN, NIVEAUX_SUGGERES } from "../_lib/referentiels";
import type { PickerOption } from "./EntityPicker";
import { FormFooter } from "./FormFooter";
import { FilierePicker } from "./Pickers";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

interface ClasseFormProps {
  /** Classe existante (modification) ; absente en création. */
  initial?: ClasseResponseDto;
  submitLabel: string;
  submitting: boolean;
  apiError?: string;
  onSubmit: (values: CreateClasseBody) => void;
  onCancel?: () => void;
}

/**
 * Formulaire classe (création et modification), miroir de CreateClasseDto /
 * UpdateClasseDto. La filière est obligatoire et choisie dans un sélecteur
 * paginé alimenté par GET /filieres ; le niveau est un texte libre, avec
 * des suggestions (L1 à M2).
 */
export function ClasseForm({ initial, submitLabel, submitting, apiError, onSubmit, onCancel }: ClasseFormProps) {
  const [codeClasse, setCodeClasse] = useState(initial?.codeClasse ?? "");
  const [libelle, setLibelle] = useState(initial?.libelle ?? "");
  const [niveau, setNiveau] = useState(initial?.niveau ?? "");
  const [filiere, setFiliere] = useState<PickerOption | null>(
    initial ? { id: initial.filiereId, primary: initial.filiere.code, secondary: initial.filiere.nom } : null,
  );
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError("");
    if (!filiere) {
      setValidationError("Choisissez la filière de rattachement de la classe.");
      return;
    }
    const values: CreateClasseBody = {
      codeClasse: codeClasse.trim(),
      libelle: libelle.trim(),
      niveau: niveau.trim(),
      filiereId: filiere.id,
    };
    if (!values.codeClasse || !values.libelle || !values.niveau) {
      setValidationError("Le code, le libellé et le niveau sont obligatoires.");
      return;
    }
    onSubmit(values);
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <legend className="sr-only">Informations de la classe</legend>
        <Exigence pour="filiere" manque={!filiere} message="Choisissez la filière de la classe." />

        <Field label="Code de la classe" htmlFor="codeClasse" required hint={`Ex. SEDU-L3-A. ${CODE_HINT}`}>
          <input
            id="codeClasse"
            required
            maxLength={30}
            pattern={CODE_PATTERN}
            title="Lettres majuscules, chiffres, « - » ou « _ »"
            value={codeClasse}
            onChange={(e) => setCodeClasse(e.target.value.toUpperCase())}
            autoComplete="off"
            className={`${INPUT_CLASS} font-mono`}
          />
        </Field>
        <Field label="Niveau" htmlFor="niveau" required hint="Texte libre, ex. L1, L2, L3, M1, M2.">
          <input
            id="niveau"
            required
            maxLength={20}
            list="niveaux-suggeres"
            value={niveau}
            onChange={(e) => setNiveau(e.target.value)}
            autoComplete="off"
            className={INPUT_CLASS}
          />
          <datalist id="niveaux-suggeres">
            {NIVEAUX_SUGGERES.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </Field>
        <Field label="Libellé" htmlFor="libelle" required wide>
          <input
            id="libelle"
            required
            maxLength={150}
            value={libelle}
            onChange={(e) => setLibelle(e.target.value)}
            placeholder="Licence 3 - Section A"
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Filière" htmlFor="filiere" required wide>
          <FilierePicker
            id="filiere"
            value={filiere}
            onChange={setFiliere}
            emptyLabel="Aucune filière choisie"
            disabled={submitting}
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
