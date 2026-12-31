"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";
import type { Consommable } from "@/lib/types/laboratoires";
import { API_LABORATOIRES, LIBELLE_MAX, lireQuantite, QUANTITE_ATTENDUE } from "../_lib/laboratoires";

/** Fiche d'un consommable, jamais son stock — POST /laboratoires/:id/consommables, PUT /laboratoires/consommables/:id. */
export function ConsommableForm({
  laboratoireId,
  initial,
  onDone,
  onCancel,
}: {
  laboratoireId: string;
  initial?: Consommable;
  onDone: (consommable: Consommable) => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [designation, setDesignation] = useState(initial?.designation ?? "");
  const [unite, setUnite] = useState(initial?.unite ?? "");
  const [seuil, setSeuil] = useState(initial?.seuilAlerte?.replace(".", ",") ?? "");

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const corps = {
      designation: designation.trim(),
      unite: unite.trim(),
      seuilAlerte: seuil.trim() ? lireQuantite(seuil) : null,
    };
    const fait = initial
      ? await run<Consommable>(`${API_LABORATOIRES}/consommables/${initial.id}`, "PUT", {
          ...corps,
          version: initial.version,
        })
      : await run<Consommable>(`${API_LABORATOIRES}/${laboratoireId}/consommables`, "POST", corps);
    if (fait) onDone(fait);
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
            placeholder="Ex. éthanol 96 %"
            value={designation}
            onChange={(e) => setDesignation(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Unité" htmlFor="unite" hint="Elle ne change plus après la première entrée." required>
          <input
            id="unite"
            type="text"
            required
            maxLength={30}
            placeholder="Ex. L, g, boîte"
            value={unite}
            onChange={(e) => setUnite(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Seuil d'alerte"
          htmlFor="seuil"
          hint="Le responsable est prévenu quand le stock descend à ce niveau. Vide : aucune alerte."
        >
          <input
            id="seuil"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={seuil}
            onChange={(e) => setSeuil(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Exigence pour="seuil" manque={!!seuil.trim() && !lireQuantite(seuil)} message={QUANTITE_ATTENDUE} />
      </fieldset>
      <FormFooter
        validationError=""
        apiError={error}
        submitting={submitting}
        submitLabel={initial ? "Enregistrer" : "Ajouter le consommable"}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
