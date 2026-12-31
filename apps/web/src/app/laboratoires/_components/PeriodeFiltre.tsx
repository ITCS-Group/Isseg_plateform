"use client";

import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";

export interface Periode {
  du: string;
  au: string;
  inclureAnnules: boolean;
}

export const PERIODE_VIDE: Periode = { du: "", au: "", inclureAnnules: false };

/** Paramètres de requête communs aux séances et aux mouvements. */
export const parametresPeriode = ({ du, au, inclureAnnules }: Periode): Record<string, string> => ({
  ...(du && { du }),
  ...(au && { au }),
  ...(inclureAnnules && { inclureAnnules: "true" }),
});

/** Période et saisies annulées ; appliqué dès le changement. */
export function PeriodeFiltre({
  value,
  onChange,
  labelAnnules,
}: {
  value: Periode;
  onChange: (periode: Periode) => void;
  labelAnnules: string;
}) {
  return (
    <div className="mt-3 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 sm:grid-cols-2">
      <Field label="Du" htmlFor="filtre-du">
        <input
          id="filtre-du"
          type="date"
          max={value.au || undefined}
          value={value.du}
          onChange={(e) => onChange({ ...value, du: e.target.value })}
          className={INPUT_CLASS}
        />
      </Field>
      <Field label="Au" htmlFor="filtre-au">
        <input
          id="filtre-au"
          type="date"
          min={value.du || undefined}
          value={value.au}
          onChange={(e) => onChange({ ...value, au: e.target.value })}
          className={INPUT_CLASS}
        />
      </Field>
      <label className="col-span-full flex items-center gap-2 text-sm text-navy">
        <input
          type="checkbox"
          checked={value.inclureAnnules}
          onChange={(e) => onChange({ ...value, inclureAnnules: e.target.checked })}
          className="h-4 w-4 accent-navy"
        />
        {labelAnnules}
      </label>
    </div>
  );
}
