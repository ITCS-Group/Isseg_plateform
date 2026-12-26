"use client";

import { useAuthStore } from "@/lib/auth";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { libelleRubrique } from "../_lib/courriers";

/** Choix d'une rubrique du chrono — GET /courriers/rubriques. */
export function ChampRubrique({
  value,
  onChange,
  disabled,
  initiale,
}: {
  value: string;
  onChange: (rubrique: string) => void;
  disabled: boolean;
  /** Rubrique déjà enregistrée : reste proposée même retirée de la configuration. */
  initiale?: string;
}) {
  const { accessToken } = useAuthStore();
  const { data, status, error, reload } = useResource<{ rubriques: string[] }>("/courriers/rubriques", accessToken);
  const proposees = data?.rubriques ?? [];
  const choix = initiale && !proposees.includes(initiale) ? [initiale, ...proposees] : proposees;

  return (
    <Field label="Rubrique" htmlFor="rubrique" required>
      <select
        id="rubrique"
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || !data}
        className={INPUT_CLASS}
      >
        <option value="">{status === "loading" ? "Chargement…" : "Choisir une rubrique"}</option>
        {choix.map((r) => (
          <option key={r} value={r}>
            {libelleRubrique(r)}
          </option>
        ))}
      </select>
      {status === "error" && (
        <p className="mt-1 text-xs text-status-red" role="alert">
          {error}{" "}
          <button type="button" onClick={reload} className="font-medium underline">
            Réessayer
          </button>
        </p>
      )}
    </Field>
  );
}
