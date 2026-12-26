"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { DetailItem, Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import type { ContenuEnseignant, FichePersonnel } from "@/lib/types/personnel";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface FicheEnseignantProps {
  fiche: FichePersonnel;
  editing: boolean;
  submitting: boolean;
  apiError?: string;
  onEdit: () => void;
  onSubmit: (contenu: ContenuEnseignant) => void;
  onCancel: () => void;
}

/** Spécialité et grade, sans lesquels une personne ne peut pas être titulaire d'un cours. */
export function FicheEnseignant({ fiche, editing, submitting, apiError, onEdit, onSubmit, onCancel }: FicheEnseignantProps) {
  const { enseignant, actif } = fiche;
  return (
    <section
      aria-labelledby="titre-enseignant"
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
    >
      <h2 id="titre-enseignant" className="text-base font-semibold text-navy">
        Enseignement
      </h2>
      {!enseignant && (
        <p className="mt-1 text-sm text-navy/60">
          {actif
            ? "Cette personne n'est pas enregistrée comme enseignant : aucun cours ne peut lui être confié."
            : "Cette personne n'est pas enregistrée comme enseignant. Réactivez d'abord sa fiche si elle doit le devenir."}
        </p>
      )}
      {enseignant && !editing && (
        <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DetailItem label="Spécialité">{enseignant.specialite}</DetailItem>
          <DetailItem label="Grade">{enseignant.grade}</DetailItem>
        </dl>
      )}
      {(enseignant || actif) && (
        <p className="mt-3 text-sm text-navy/60">
          Pour saisir des notes, la personne doit aussi avoir le rôle « Enseignant » sur son compte :
          c&apos;est l&apos;administrateur qui le donne.
        </p>
      )}
      {editing ? (
        <FormulaireEnseignant
          initial={enseignant}
          submitting={submitting}
          apiError={apiError}
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      ) : (
        (enseignant || actif) && (
          <button type="button" onClick={onEdit} className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}>
            {enseignant ? "Modifier la spécialité ou le grade" : "Enregistrer comme enseignant"}
          </button>
        )
      )}
    </section>
  );
}

interface FormulaireProps {
  initial: ContenuEnseignant | null;
  submitting: boolean;
  apiError?: string;
  onSubmit: (contenu: ContenuEnseignant) => void;
  onCancel: () => void;
}

function FormulaireEnseignant({ initial, submitting, apiError, onSubmit, onCancel }: FormulaireProps) {
  const [specialite, setSpecialite] = useState(initial?.specialite ?? "");
  const [grade, setGrade] = useState(initial?.grade ?? "");
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const contenu = { specialite: specialite.trim(), grade: grade.trim() };
    if (!contenu.specialite || !contenu.grade) {
      return setValidationError("La spécialité et le grade sont obligatoires.");
    }
    setValidationError("");
    onSubmit(contenu);
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <legend className="sr-only">Fiche d&apos;enseignant</legend>
        <Field label="Spécialité" htmlFor="specialite" required hint="Par exemple : Didactique des mathématiques.">
          <input
            id="specialite"
            required
            maxLength={150}
            value={specialite}
            onChange={(e) => setSpecialite(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Grade" htmlFor="grade" required hint="Par exemple : Maître-assistant.">
          <input
            id="grade"
            required
            maxLength={100}
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      <FormFooter
        validationError={validationError}
        apiError={apiError}
        submitting={submitting}
        submitLabel={initial ? "Enregistrer" : "Enregistrer comme enseignant"}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
