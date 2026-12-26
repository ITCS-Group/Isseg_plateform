"use client";

import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import type { GroupeElectrogene } from "@/lib/types/energie";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_GROUPES } from "../_lib/energie";

/** Choix d'un groupe : l'institut en a quelques-uns, une page de l'API suffit. */
export function SelectGroupe({
  id,
  label,
  vide,
  value,
  onChange,
  required,
}: {
  id: string;
  label: string;
  /** Libellé du choix vide. */
  vide: string;
  value: string;
  onChange: (id: string) => void;
  required?: boolean;
}) {
  const { accessToken } = useAuthStore();
  const { data, status, error, refetch } = usePaginatedFetch<GroupeElectrogene>(API_GROUPES, {
    token: accessToken,
    limit: 100,
    enabled: !!accessToken,
  });
  return (
    <Field label={label} htmlFor={id} required={required}>
      <select
        id={id}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={status !== "ready"}
        className={INPUT_CLASS}
      >
        <option value="">{status === "loading" ? "Chargement…" : vide}</option>
        {data?.map((g) => (
          <option key={g.id} value={g.id}>
            {g.code} : {g.libelle}
            {!g.actif && " (hors service)"}
          </option>
        ))}
      </select>
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
    </Field>
  );
}
