"use client";

import type { PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import type { LocalCreneau } from "@/components/emploi-du-temps/emploi-du-temps";
import { LocalPicker } from "@/components/LocalPicker";

export interface Horaire {
  heureDebut: string;
  heureFin: string;
  local: PickerOption | null;
}

export const horaireDe = (p?: { heureDebut: string; heureFin: string; local: LocalCreneau | null }): Horaire => ({
  heureDebut: p?.heureDebut ?? "",
  heureFin: p?.heureFin ?? "",
  local: p?.local
    ? { id: p.local.id, primary: p.local.code, secondary: `${p.local.libelle}, ${p.local.batiment}` }
    : null,
});

/** Heures et salle, communes au créneau de la semaine type et au report d'une séance. */
export function HoraireFields({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: Horaire;
  onChange: (value: Horaire) => void;
  disabled: boolean;
}) {
  return (
    <>
      <Field label="Début" htmlFor={`${id}-debut`} required>
        <input
          id={`${id}-debut`}
          type="time"
          required
          value={value.heureDebut}
          onChange={(e) => onChange({ ...value, heureDebut: e.target.value })}
          className={INPUT_CLASS}
        />
      </Field>
      <Field label="Fin" htmlFor={`${id}-fin`} required>
        <input
          id={`${id}-fin`}
          type="time"
          required
          value={value.heureFin}
          onChange={(e) => onChange({ ...value, heureFin: e.target.value })}
          className={INPUT_CLASS}
        />
      </Field>
      <div className="min-w-0 sm:col-span-2">
        <Field label="Salle" htmlFor={`${id}-salle`}>
          <LocalPicker
            id={`${id}-salle`}
            value={value.local}
            onChange={(local) => onChange({ ...value, local })}
            emptyLabel="Salle à attribuer plus tard"
            disabled={disabled}
          />
        </Field>
      </div>
    </>
  );
}
