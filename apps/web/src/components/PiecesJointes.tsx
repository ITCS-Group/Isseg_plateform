"use client";

import { useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { telechargerFichier } from "@/lib/fichiers";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { formatTaille } from "@/app/etudiant/_lib/memoire";

export interface PieceJointe {
  fichierId: string;
  nomOriginal: string;
  taille: number;
  ajouteLe: string;
}

/** Justificatifs d'un dossier, téléchargeables, et le formulaire d'ajout de l'espace qui le constitue (`children`). */
export function PiecesJointes<T extends PieceJointe>({
  pieces,
  titre = "Justificatifs",
  aucune = "Aucun justificatif joint.",
  detail,
  children,
}: {
  pieces: T[];
  titre?: string;
  /** Dit quand la liste est vide. */
  aucune?: string;
  /** Complément propre au dossier, sous le nom de la pièce. */
  detail?: (piece: T) => ReactNode;
  children?: ReactNode;
}) {
  const { accessToken } = useAuthStore();
  const [enCours, setEnCours] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function telecharger(piece: T) {
    if (!accessToken) return;
    setEnCours(piece.fichierId);
    setError("");
    try {
      await telechargerFichier(piece.fichierId, piece.nomOriginal, accessToken);
    } catch (e) {
      setError(mutationErrorMessage(e));
    } finally {
      setEnCours(null);
    }
  }

  return (
    <section
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-pieces"
    >
      <h2 id="titre-pieces" className="text-base font-semibold text-navy">
        {titre}
      </h2>
      {pieces.length === 0 && <p className="mt-1 text-sm text-navy/60">{aucune}</p>}
      <ul className="mt-3 divide-y divide-navy/5">
        {pieces.map((p) => (
          <li
            key={p.fichierId}
            className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="break-all text-sm font-medium text-navy">{p.nomOriginal}</p>
              <p className="text-xs text-navy/60">
                Ajouté le {formatDateTime(p.ajouteLe)} · {formatTaille(p.taille)}
              </p>
              {detail?.(p)}
            </div>
            <button
              type="button"
              onClick={() => telecharger(p)}
              disabled={enCours !== null}
              aria-label={`Télécharger ${p.nomOriginal}`}
              className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
            >
              <Download size={16} strokeWidth={1.75} aria-hidden="true" />
              {enCours === p.fichierId ? "Téléchargement…" : "Télécharger"}
            </button>
          </li>
        ))}
      </ul>
      {error && <ErrorState message={error} />}
      {children}
    </section>
  );
}
