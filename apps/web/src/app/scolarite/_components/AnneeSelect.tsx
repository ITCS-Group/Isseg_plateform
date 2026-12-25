"use client";

import { useAuthStore } from "@/lib/auth";
import type { AnneeUniversitaireResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { INPUT_CLASS } from "@/app/bibliotheque/_components/ui";

/**
 * Choix de l'année universitaire — GET /annees-universitaires, les vingt plus
 * récentes. La valeur vide désigne l'année active.
 */
export function AnneeSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (anneeId: string, annees: AnneeUniversitaireResponseDto[]) => void;
}) {
  const { accessToken } = useAuthStore();
  const { data, status, error, refetch } = usePaginatedFetch<AnneeUniversitaireResponseDto>(
    "/annees-universitaires",
    { token: accessToken, limit: 20, enabled: !!accessToken },
  );
  const annees = data ?? [];
  const active = annees.find((a) => a.estActive);

  return (
    <>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value, annees)}
        disabled={status !== "ready"}
        className={INPUT_CLASS}
      >
        <option value="">
          {status === "loading" ? "Chargement…" : active ? `${active.libelle} (active)` : "Aucune année active"}
        </option>
        {annees
          .filter((a) => !a.estActive)
          .map((a) => (
            <option key={a.id} value={a.id}>
              {a.libelle}
            </option>
          ))}
      </select>
      {status === "error" && (
        <p className="mt-1 text-xs text-status-red" role="alert">
          {error}{" "}
          <button type="button" onClick={refetch} className="font-medium underline">
            Réessayer
          </button>
        </p>
      )}
    </>
  );
}
