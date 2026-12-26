"use client";

import { useState, type FormEvent } from "react";
import type { AnneeUniversitaireResponseDto, CreateAnneeUniversitaireBody } from "@/lib/types/referentiels";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { toDateInputValue } from "../_lib/referentiels";
import { FormFooter } from "./FormFooter";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface AnneeFormProps {
  /** Année existante (modification) ; absente en création. */
  initial?: AnneeUniversitaireResponseDto;
  submitLabel: string;
  submitting: boolean;
  apiError?: string;
  onSubmit: (values: CreateAnneeUniversitaireBody) => void;
  onCancel?: () => void;
}

/**
 * Formulaire année universitaire (création et modification), miroir de
 * CreateAnneeUniversitaireDto / UpdateAnneeUniversitaireDto. `estActive` n'y
 * figure jamais : l'API le refuse, l'activation passe par l'action dédiée.
 */
export function AnneeForm({ initial, submitLabel, submitting, apiError, onSubmit, onCancel }: AnneeFormProps) {
  const [libelle, setLibelle] = useState(initial?.libelle ?? "");
  const [dateDebut, setDateDebut] = useState(toDateInputValue(initial?.dateDebut));
  const [dateFin, setDateFin] = useState(toDateInputValue(initial?.dateFin));
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError("");
    const values: CreateAnneeUniversitaireBody = { libelle: libelle.trim(), dateDebut, dateFin };
    if (!values.libelle || !dateDebut || !dateFin) {
      setValidationError("Le libellé, la date de début et la date de fin sont obligatoires.");
      return;
    }
    // Comparaison lexicographique valable sur le format AAAA-MM-JJ.
    if (dateFin <= dateDebut) {
      setValidationError("La date de fin doit être strictement postérieure à la date de début.");
      return;
    }
    onSubmit(values);
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <legend className="sr-only">Informations de l&rsquo;année universitaire</legend>

        <Field label="Libellé" htmlFor="libelle" required wide hint="Ex. 2026-2027. Doit être unique.">
          <input
            id="libelle"
            required
            maxLength={20}
            value={libelle}
            onChange={(e) => setLibelle(e.target.value)}
            placeholder="2026-2027"
            autoComplete="off"
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Date de début" htmlFor="dateDebut" required>
          <input
            id="dateDebut"
            type="date"
            required
            value={dateDebut}
            onChange={(e) => setDateDebut(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Date de fin" htmlFor="dateFin" required hint="Strictement postérieure à la date de début.">
          <input
            id="dateFin"
            type="date"
            required
            min={dateDebut || undefined}
            value={dateFin}
            onChange={(e) => setDateFin(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>

      {!initial && (
        <p className="mt-4 text-sm text-navy/60">
          L&rsquo;année est créée inactive. Pour en faire l&rsquo;année en cours, utilisez ensuite
          l&rsquo;action « Activer » depuis sa fiche.
        </p>
      )}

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
