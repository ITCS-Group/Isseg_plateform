"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";
import type { SessionCertifiante, SessionSaisie } from "@/lib/types/certifications";
import { INTITULE_MAX } from "../_lib/certifications";

/** Intitulé, dates et assiduité exigée d'une session. */
export function SessionForm({
  initial,
  submitLabel,
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: SessionCertifiante;
  submitLabel: string;
  submitting: boolean;
  error: string;
  onSubmit: (session: SessionSaisie) => void;
  onCancel: () => void;
}) {
  const [intitule, setIntitule] = useState(initial?.intitule ?? "");
  const [dateDebut, setDateDebut] = useState(initial?.dateDebut ?? "");
  const [dateFin, setDateFin] = useState(initial?.dateFin ?? "");
  const [assiduite, setAssiduite] = useState(initial?.assiduiteMinimum ? String(initial.assiduiteMinimum) : "");

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    onSubmit({
      intitule: intitule.trim(),
      dateDebut,
      dateFin,
      assiduiteMinimum: assiduite ? Number(assiduite) : null,
    });
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Intitulé du programme" htmlFor="intitule" hint="Il figure sur le certificat." required wide>
          <input
            id="intitule"
            type="text"
            required
            minLength={2}
            maxLength={INTITULE_MAX}
            placeholder="Ex. administration scolaire"
            value={intitule}
            onChange={(e) => setIntitule(e.target.value)}
            disabled={submitting}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Début" htmlFor="date-debut" required>
          <input
            id="date-debut"
            type="date"
            required
            min="2000-01-01"
            max="2099-12-31"
            value={dateDebut}
            onChange={(e) => setDateDebut(e.target.value)}
            disabled={submitting}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Fin" htmlFor="date-fin" hint="Travail à distance compris." required>
          <input
            id="date-fin"
            type="date"
            required
            min={dateDebut || "2000-01-01"}
            max="2099-12-31"
            value={dateFin}
            onChange={(e) => setDateFin(e.target.value)}
            disabled={submitting}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Assiduité exigée pour réussir, en %"
          htmlFor="assiduite"
          hint="Laissez vide si aucune n'est exigée. Elle ne change plus après le premier résultat."
        >
          <input
            id="assiduite"
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            step={1}
            value={assiduite}
            onChange={(e) => setAssiduite(e.target.value)}
            disabled={submitting}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      <FormFooter
        validationError=""
        apiError={error}
        submitting={submitting}
        submitLabel={submitLabel}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
