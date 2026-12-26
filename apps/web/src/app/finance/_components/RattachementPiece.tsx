"use client";

import { useState, type FormEvent } from "react";
import type { EngagementDetail, PieceEngagement } from "@/lib/types/engagements";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

/**
 * Pièce exigée que fournit une pièce jointe, modifiable tant que le dossier
 * l'est — PATCH /engagements-depense/:id/pieces/:fichierId.
 */
export function RattachementPiece({
  engagement,
  piece,
  modifiable,
  onDone,
}: {
  engagement: EngagementDetail;
  piece: PieceEngagement;
  modifiable: boolean;
  onDone: (engagement: EngagementDetail) => void;
}) {
  const { submitting, error, run } = useSubmit();
  const exigees = engagement.completude.piecesExigees;
  // Une pièce rattachée à l'ancien type du dossier ne compte plus : elle se lit comme complémentaire.
  const actuelle = exigees.find((p) => p.id === piece.pieceExigeeId);
  const [choix, setChoix] = useState(actuelle?.id ?? "");

  if (exigees.length === 0) return null;
  if (!modifiable) {
    return <p className="mt-1 text-xs text-navy/60">{actuelle?.libelle ?? "Pièce complémentaire"}</p>;
  }

  async function rattacher(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const suivant = await run<EngagementDetail>(
      `/engagements-depense/${engagement.id}/pieces/${piece.fichierId}`,
      "PATCH",
      { version: engagement.version, pieceExigeeId: choix || null },
    );
    if (suivant) onDone(suivant);
  }

  return (
    <Formulaire onSubmit={rattacher} className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center">
      <select
        value={choix}
        onChange={(e) => setChoix(e.target.value)}
        disabled={submitting}
        aria-label={`Pièce exigée fournie par ${piece.nomOriginal}`}
        className={`${INPUT_CLASS} min-w-0`}
      >
        <option value="">Pièce complémentaire</option>
        {exigees.map((p) => (
          <option key={p.id} value={p.id}>
            {p.libelle}
          </option>
        ))}
      </select>
      {choix !== (actuelle?.id ?? "") && (
        <button type="submit" disabled={submitting} className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}>
          {submitting ? "Envoi…" : "Rattacher"}
        </button>
      )}
      {error && (
        <p className="text-xs text-status-red" role="alert">
          {error}
        </p>
      )}
    </Formulaire>
  );
}
