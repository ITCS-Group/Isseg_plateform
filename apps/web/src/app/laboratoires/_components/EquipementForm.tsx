"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";
import type { Equipement } from "@/lib/types/laboratoires";
import { API_LABORATOIRES, LIBELLE_MAX, QUANTITE_EQUIPEMENT_MAX, TEXTE_MAX } from "../_lib/laboratoires";

/** Ajout ou correction d'un matériel — POST /laboratoires/:id/equipements, PUT /laboratoires/equipements/:id. */
export function EquipementForm({
  laboratoireId,
  initial,
  onDone,
  onCancel,
}: {
  laboratoireId: string;
  initial?: Equipement;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [designation, setDesignation] = useState(initial?.designation ?? "");
  const [quantite, setQuantite] = useState(initial ? String(initial.quantite) : "");
  const [enPanne, setEnPanne] = useState(String(initial?.enPanne ?? 0));
  const [observations, setObservations] = useState(initial?.observations ?? "");

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const corps = {
      designation: designation.trim(),
      quantite: Number(quantite),
      enPanne: Number(enPanne),
      observations: observations.trim() || null,
    };
    const fait = initial
      ? await run<Equipement>(`${API_LABORATOIRES}/equipements/${initial.id}`, "PUT", {
          ...corps,
          version: initial.version,
        })
      : await run<Equipement>(`${API_LABORATOIRES}/${laboratoireId}/equipements`, "POST", corps);
    if (fait) onDone(initial ? `« ${fait.designation} » enregistré.` : `« ${fait.designation} » ajouté.`);
  }

  return (
    <Formulaire onSubmit={enregistrer} className="mt-3 rounded-xl border border-navy/10 bg-page p-3 md:p-4">
      <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Désignation" htmlFor="designation" required wide>
          <input
            id="designation"
            type="text"
            required
            maxLength={LIBELLE_MAX}
            placeholder="Ex. microscope optique"
            value={designation}
            onChange={(e) => setDesignation(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Quantité"
          htmlFor="quantite"
          hint={initial && "Mettez 0 pour le sortir de l'inventaire."}
          required
        >
          <input
            id="quantite"
            type="number"
            inputMode="numeric"
            required
            min={initial ? 0 : 1}
            max={QUANTITE_EQUIPEMENT_MAX}
            step={1}
            value={quantite}
            onChange={(e) => setQuantite(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Dont en panne" htmlFor="en-panne" required>
          <input
            id="en-panne"
            type="number"
            inputMode="numeric"
            required
            min={0}
            max={quantite || QUANTITE_EQUIPEMENT_MAX}
            step={1}
            value={enPanne}
            onChange={(e) => setEnPanne(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Observations" htmlFor="observations" wide>
          <textarea
            id="observations"
            rows={2}
            maxLength={TEXTE_MAX}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      <FormFooter
        validationError=""
        apiError={error}
        submitting={submitting}
        submitLabel={initial ? "Enregistrer" : "Ajouter le matériel"}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
