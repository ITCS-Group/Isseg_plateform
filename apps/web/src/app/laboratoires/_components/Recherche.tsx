"use client";

import { useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Recherche par désignation ; vider le champ revient à la liste entière. */
export function Recherche({ q, onChange }: { q: string; onChange: (q: string) => void }) {
  const [saisie, setSaisie] = useState(q);

  function rechercher(e: FormEvent) {
    e.preventDefault();
    onChange(saisie.trim());
  }

  return (
    <Formulaire onSubmit={rechercher} role="search" className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
      <div className="min-w-0 flex-1">
        <Field label="Désignation" htmlFor="recherche">
          <input
            id="recherche"
            type="search"
            maxLength={100}
            value={saisie}
            onChange={(e) => {
              setSaisie(e.target.value);
              if (e.target.value === "" && q) onChange("");
            }}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      <button type="submit" className={SECONDARY_BUTTON_CLASS}>
        <Search size={16} strokeWidth={2} aria-hidden="true" />
        Rechercher
      </button>
    </Formulaire>
  );
}
