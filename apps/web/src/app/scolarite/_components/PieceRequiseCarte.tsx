"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { PieceReferentiel } from "@/lib/types/inscriptions";
import type { FiliereResponseDto } from "@/lib/types/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { BADGE_A_FAIRE, BADGE_NEUTRE } from "@/components/diplomes/signataire";
import { API_PIECES_REQUISES, contenuPiece, type ContenuPiece } from "../_lib/pieces-requises";
import { PieceRequiseForm } from "./PieceRequiseForm";

/** Nom de la filière à laquelle la pièce est réservée : l'API de la liste n'en donne que l'identifiant. */
function FiliereReservee({ id }: { id: string }) {
  const { accessToken } = useAuthStore();
  const { data, status } = useResource<FiliereResponseDto>(`/filieres/${id}`, accessToken);
  return <>{data ? data.nom : status === "error" ? "une filière (nom indisponible)" : "…"}</>;
}

/** Une pièce à fournir — PATCH /pieces-requises/:id. Jamais supprimée : elle cesse d'être demandée. */
export function PieceRequiseCarte({
  piece: p,
  onDone,
}: {
  piece: PieceReferentiel;
  onDone: (message: string) => void;
}) {
  const { submitting, error, run, reset } = useSubmit();
  /** Contenu à l'ouverture : seuls les champs changés partent, ceux d'un collègue sont gardés. */
  const [initial, setInitial] = useState<ContenuPiece | null>(null);

  async function modifier(corps: object, message: string) {
    if (!(await run(`${API_PIECES_REQUISES}/${p.id}`, "PATCH", corps))) return;
    setInitial(null);
    onDone(message);
  }

  function ouvrir(contenu: ContenuPiece | null) {
    reset();
    setInitial(contenu);
  }

  return (
    <li className="rounded-2xl border border-navy/10 bg-white p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <p className="break-words font-medium text-navy">
            {p.libelle}
            {p.nombreExemplaires > 1 && ` (${p.nombreExemplaires} exemplaires)`}
          </p>
          {p.description && (
            <p className="mt-0.5 whitespace-pre-line break-words text-sm text-navy/70">{p.description}</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {!p.actif && <StatusBadge label="Plus demandée" className={BADGE_NEUTRE} />}
            <StatusBadge
              label={p.obligatoire ? "Obligatoire" : "Facultative"}
              className={p.obligatoire && p.actif ? BADGE_A_FAIRE : BADGE_NEUTRE}
            />
            {p.fichierExige && <StatusBadge label="Scan exigé" className={BADGE_NEUTRE} />}
          </div>
          <p className="mt-2 break-words text-xs text-navy/60">
            {p.filiereId ? (
              <>
                Réservée à : <FiliereReservee id={p.filiereId} />
              </>
            ) : (
              "Toutes les filières"
            )}
            {p.source && ` · ${p.source}`}
          </p>
        </div>
        {!initial && (
          <div className="flex flex-shrink-0 flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => ouvrir(contenuPiece(p))}
              disabled={submitting}
              aria-label={`Modifier la pièce ${p.libelle}`}
              className={SECONDARY_BUTTON_CLASS}
            >
              Modifier
            </button>
            <button
              type="button"
              onClick={() =>
                modifier(
                  { actif: !p.actif },
                  p.actif
                    ? `« ${p.libelle} » n'est plus demandée. Les pièces déjà constatées restent dans les dossiers.`
                    : `« ${p.libelle} » est de nouveau demandée, y compris dans les dossiers en cours.`,
                )
              }
              disabled={submitting}
              aria-label={`${p.actif ? "Ne plus demander" : "Demander de nouveau"} la pièce ${p.libelle}`}
              className={SECONDARY_BUTTON_CLASS}
            >
              {submitting ? "Envoi…" : p.actif ? "Ne plus demander" : "Demander de nouveau"}
            </button>
          </div>
        )}
      </div>
      {initial && (
        <PieceRequiseForm
          initial={initial}
          submitLabel="Enregistrer la pièce"
          pending={submitting}
          onSubmit={(contenu) => modifier(contenu, "Modification enregistrée.")}
          onCancel={() => ouvrir(null)}
        />
      )}
      {error && <ErrorState message={error} />}
    </li>
  );
}
