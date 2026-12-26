"use client";

import { useState, type FormEvent } from "react";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Miroir de la limite de DelivranceDto (API). */
const REMIS_A_MAX = 200;

/** Remise d'un document officiel ou d'un diplôme : à qui il est donné. */
export function RemiseForm({ pending, onSubmit }: { pending: boolean; onSubmit: (remisA: string) => void }) {
  const [remisA, setRemisA] = useState("");

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (remisA.trim() && !pending) onSubmit(remisA.trim());
  }

  return (
    <Formulaire onSubmit={enregistrer}>
      <div className="mt-3">
        <Field
          label="Remis à"
          htmlFor="remis-a"
          hint="L'étudiant en personne, ou le nom de la personne mandatée."
          required
        >
          <input
            id="remis-a"
            required
            maxLength={REMIS_A_MAX}
            autoComplete="off"
            value={remisA}
            onChange={(e) => setRemisA(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      <button
        type="submit"
        disabled={pending}
        className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
      >
        {pending ? "Enregistrement…" : "Enregistrer la remise"}
      </button>
    </Formulaire>
  );
}
