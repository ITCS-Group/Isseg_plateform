"use client";

import type { PieceExigee } from "@/lib/types/engagements";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { BADGE_A_FAIRE, BADGE_NEUTRE } from "@/components/diplomes/signataire";
import { ReferenceForm } from "./ReferenceForm";
import { useEditionReference } from "./useEditionReference";

/** Une pièce exigée d'un type de dépense — PATCH /types-depense/:id/pieces/:pieceId. */
export function PieceExigeeLigne({
  piece: p,
  gestion,
  onDone,
}: {
  piece: PieceExigee;
  gestion: boolean;
  onDone: (message: string) => void;
}) {
  const edition = useEditionReference(p, `/types-depense/${p.typeDepenseId}/pieces/${p.id}`, onDone);

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="break-words text-sm font-medium text-navy">{p.libelle}</p>
          {p.description && <p className="mt-0.5 whitespace-pre-line break-words text-sm text-navy/70">{p.description}</p>}
          <div className="mt-1">
            {!p.actif ? (
              <StatusBadge label="Plus exigée" className={BADGE_NEUTRE} />
            ) : (
              <StatusBadge
                label={p.obligatoire ? "Obligatoire" : "Facultative"}
                className={p.obligatoire ? BADGE_A_FAIRE : BADGE_NEUTRE}
              />
            )}
          </div>
        </div>
        {gestion && !edition.initial && (
          <div className="flex flex-shrink-0 flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={edition.ouvrir}
              disabled={edition.submitting}
              aria-label={`Modifier la pièce ${p.libelle}`}
              className={SECONDARY_BUTTON_CLASS}
            >
              Modifier
            </button>
            <button
              type="button"
              onClick={() => edition.basculer(p.actif ? "Pièce retirée : elle n'est plus exigée." : "Pièce de nouveau exigée.")}
              disabled={edition.submitting}
              aria-label={`${p.actif ? "Ne plus exiger" : "Exiger de nouveau"} la pièce ${p.libelle}`}
              className={SECONDARY_BUTTON_CLASS}
            >
              {edition.submitting ? "Envoi…" : p.actif ? "Ne plus exiger" : "Exiger de nouveau"}
            </button>
          </div>
        )}
      </div>
      {edition.initial && (
        <ReferenceForm
          piece
          initial={edition.initial}
          submitLabel="Enregistrer la pièce"
          pending={edition.submitting}
          onSubmit={edition.modifier}
          onCancel={edition.fermer}
        />
      )}
      {edition.error && <ErrorState message={edition.error} />}
    </li>
  );
}
