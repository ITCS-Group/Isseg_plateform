"use client";

import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";

interface ChoixDepartementProps {
  id: string;
  /** "" : aucun. */
  value: string;
  onChange: (id: string) => void;
  /** Libellé du choix vide. */
  vide: string;
  /** Département de la fiche, proposé même si la liste ne se charge pas. */
  actuel?: { id: string; nom: string } | null;
}

/** Département de rattachement — GET /personnels/departements. L'institut en compte cinq. */
export function ChoixDepartement({ id, value, onChange, vide, actuel }: ChoixDepartementProps) {
  const { accessToken } = useAuthStore();
  const { data, status, error, refetch } = usePaginatedFetch<{ id: string; nom: string }>(
    "/personnels/departements",
    { token: accessToken, limit: 100, enabled: !!accessToken },
  );
  const options = data ?? (actuel ? [actuel] : []);
  return (
    <div className="min-w-0">
      <Field label="Département" htmlFor={id}>
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={INPUT_CLASS}>
          <option value="">{status === "loading" ? "Chargement…" : vide}</option>
          {options.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nom}
            </option>
          ))}
        </select>
      </Field>
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
    </div>
  );
}
