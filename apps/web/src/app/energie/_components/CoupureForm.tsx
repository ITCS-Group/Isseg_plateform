"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import type { CoupureCourant } from "@/lib/types/energie";
import { heureLocale, OBSERVATIONS_MAX, versIso } from "../_lib/energie";
import { SelectGroupe } from "./SelectGroupe";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Ce que le groupe a fait pendant la coupure. */
const SECOURS = { AUCUN: "Aucun groupe concerné", DEMARRE: "Un groupe a démarré", PANNE: "Un groupe n'a pas démarré" };
type Secours = keyof typeof SECOURS;

export interface ContenuCoupure {
  debut?: string;
  fin?: string;
  groupeId?: string;
  groupeDemarre: boolean;
  observations?: string;
}

/** Déclaration d'une coupure, ou fin d'une coupure en cours (`enCours`). */
export function CoupureForm({
  enCours,
  submitting,
  apiError,
  onSubmit,
  onCancel,
}: {
  enCours?: CoupureCourant;
  submitting: boolean;
  apiError: string;
  onSubmit: (contenu: ContenuCoupure) => void;
  onCancel: () => void;
}) {
  const cle = enCours?.id ?? "nouvelle";
  const [debut, setDebut] = useState(() => heureLocale(enCours ? new Date(enCours.debut) : new Date()));
  const [fin, setFin] = useState(() => (enCours ? heureLocale(new Date()) : ""));
  const [secours, setSecours] = useState<Secours>(
    !enCours?.groupe ? "AUCUN" : enCours.groupeDemarre ? "DEMARRE" : "PANNE",
  );
  const [groupeId, setGroupeId] = useState(enCours?.groupe?.id ?? "");
  const [observations, setObservations] = useState(enCours?.observations ?? "");
  const [manque, setManque] = useState("");

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const probleme = fin && fin <= debut ? "La fin doit suivre le début." : "";
    setManque(probleme);
    if (probleme) return;
    onSubmit({
      debut: enCours ? undefined : versIso(debut),
      fin: fin ? versIso(fin) : undefined,
      groupeId: secours === "AUCUN" ? undefined : groupeId,
      groupeDemarre: secours === "DEMARRE",
      observations: observations.trim() || undefined,
    });
  }

  return (
    <Formulaire onSubmit={enregistrer} className="mt-4 rounded-xl border border-navy/10 bg-page p-3 md:p-4">
      <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        {!enCours && (
          <Field label="Début de la coupure" htmlFor={`debut-${cle}`} required>
            <input
              id={`debut-${cle}`}
              type="datetime-local"
              required
              value={debut}
              onChange={(e) => setDebut(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        )}
        <Field
          label="Retour du courant"
          htmlFor={`fin-${cle}`}
          required={!!enCours}
          hint={enCours ? undefined : "Laissez vide si le courant n'est pas revenu."}
        >
          <input
            id={`fin-${cle}`}
            type="datetime-local"
            required={!!enCours}
            value={fin}
            onChange={(e) => setFin(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Groupe électrogène" htmlFor={`secours-${cle}`} required>
          <select
            id={`secours-${cle}`}
            value={secours}
            onChange={(e) => setSecours(e.target.value as Secours)}
            className={INPUT_CLASS}
          >
            {(Object.keys(SECOURS) as Secours[])
              // Un groupe déjà noté sur la coupure ne se retire pas à sa fin.
              .filter((s) => s !== "AUCUN" || !enCours?.groupe)
              .map((s) => (
                <option key={s} value={s}>
                  {SECOURS[s]}
                </option>
              ))}
          </select>
        </Field>
        {secours !== "AUCUN" && (
          <SelectGroupe
            id={`groupe-${cle}`}
            label="Lequel ?"
            vide="Choisir…"
            value={groupeId}
            onChange={setGroupeId}
            required
          />
        )}
        <Field label="Observations" htmlFor={`observations-${cle}`} wide>
          <textarea
            id={`observations-${cle}`}
            rows={2}
            maxLength={OBSERVATIONS_MAX}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      <FormFooter
        validationError={manque}
        apiError={apiError}
        submitting={submitting}
        submitLabel={enCours ? "Enregistrer le retour du courant" : "Enregistrer la coupure"}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
