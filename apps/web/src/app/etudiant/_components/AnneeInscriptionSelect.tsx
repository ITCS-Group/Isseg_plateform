import type { MonInscription } from "@/lib/types/documents-etudiant";
import type { UsePaginatedFetchResult } from "@/lib/usePaginatedFetch";
import { INPUT_CLASS } from "@/app/bibliotheque/_components/ui";

/** Choix d'une année parmi les inscriptions de l'étudiant (cf. useMesInscriptions). */
export function AnneeInscriptionSelect({
  id,
  inscriptions,
  value,
  onChange,
  disabled,
}: {
  id: string;
  inscriptions: UsePaginatedFetchResult<MonInscription>;
  value: string;
  onChange: (anneeId: string) => void;
  disabled?: boolean;
}) {
  const { data, status, error, refetch } = inscriptions;
  return (
    <>
      <select
        id={id}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || status !== "ready" || !data?.length}
        className={INPUT_CLASS}
      >
        {status === "loading" && <option value="">Chargement…</option>}
        {status === "ready" && !data?.length && <option value="">Aucune inscription enregistrée</option>}
        {status === "ready" &&
          data?.map((i) => (
            <option key={i.anneeId} value={i.anneeId}>
              {i.anneeLibelle} · {i.classeLibelle}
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
