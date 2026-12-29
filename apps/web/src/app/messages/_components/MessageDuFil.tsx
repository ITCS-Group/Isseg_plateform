"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { formatTaille } from "@/app/etudiant/_lib/memoire";
import { useAuthStore } from "@/lib/auth";
import { telechargerFichier } from "@/lib/fichiers";
import type { MessageDetailResponseDto, PieceMessage } from "@/lib/types/messagerie";
import { etatLecture } from "../_lib/messages";

function Pieces({ pieces }: { pieces: PieceMessage[] }) {
  const { accessToken } = useAuthStore();
  const [enCours, setEnCours] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function telecharger(p: PieceMessage) {
    if (!accessToken) return;
    setEnCours(p.fichierId);
    setError("");
    try {
      await telechargerFichier(p.fichierId, p.nomOriginal, accessToken);
    } catch (e) {
      setError(mutationErrorMessage(e));
    } finally {
      setEnCours(null);
    }
  }

  return (
    <>
      <ul className="mt-3 flex flex-col gap-2 sm:items-start" aria-label="Pièces jointes">
        {pieces.map((p) => (
          <li key={p.fichierId} className="min-w-0 max-w-full">
            <button
              type="button"
              onClick={() => telecharger(p)}
              disabled={enCours !== null}
              aria-label={`Télécharger ${p.nomOriginal}`}
              className={`${SECONDARY_BUTTON_CLASS} w-full max-w-full !justify-start text-left`}
            >
              <Download size={16} strokeWidth={1.75} className="flex-shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-all">{p.nomOriginal}</span>
              <span className="flex-shrink-0 text-xs font-normal text-navy/60">{formatTaille(p.taille)}</span>
            </button>
          </li>
        ))}
      </ul>
      {error && <ErrorState message={error} />}
    </>
  );
}

/** Accusés, donnés par l'API à l'expéditeur seulement. */
function Lectures({ message: m }: { message: MessageDetailResponseDto }) {
  const etat = etatLecture(m);
  if (m.lectures.length === 0) return <p className="mt-3 text-xs text-navy/60">{etat}</p>;
  if (m.destinataires.length === 1) {
    return (
      <p className="mt-3 text-xs text-navy/60">
        {etat} le {formatDateTime(m.lectures[0].luLe)}
      </p>
    );
  }
  const luLe = new Map(m.lectures.map((l) => [l.utilisateurId, l.luLe]));
  return (
    <details className="mt-3 text-xs text-navy/60">
      <summary className="cursor-pointer py-1 hover:text-navy">{etat}</summary>
      <ul className="mt-1 space-y-1">
        {m.destinataires.map((d) => {
          const date = luLe.get(d.id);
          return (
            <li key={d.id} className="break-words">
              {d.prenom} {d.nom} : {date ? `lu le ${formatDateTime(date)}` : "pas encore lu"}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

export function MessageDuFil({
  message: m,
  moi,
  nouveau,
}: {
  message: MessageDetailResponseDto;
  moi: string | undefined;
  /** Non lu à l'ouverture de la page. */
  nouveau: boolean;
}) {
  const deMoi = m.expediteurId === moi;
  return (
    <li
      className={`rounded-2xl border p-4 md:p-6 ${deMoi ? "border-navy/10 bg-navy/5" : "border-navy/10 bg-white"}`}
    >
      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
        <p className="min-w-0 break-words text-sm font-medium text-navy">
          {deMoi ? "Vous" : `${m.expediteurPrenom} ${m.expediteurNom}`}
          {nouveau && (
            <span className="ml-2 inline-block rounded-full bg-gold px-2 py-0.5 text-xs font-semibold text-navy">
              Nouveau
            </span>
          )}
        </p>
        <p className="shrink-0 text-xs text-navy/60">{formatDateTime(m.date)}</p>
      </div>
      <p className="mt-0.5 break-words text-xs text-navy/60">
        À {m.destinataires.map((d) => (d.id === moi ? "vous" : `${d.prenom} ${d.nom}`)).join(", ")}
      </p>
      <p className="mt-3 whitespace-pre-line break-words text-sm text-navy">{m.contenu}</p>
      {m.pieces.length > 0 && <Pieces pieces={m.pieces} />}
      {deMoi && <Lectures message={m} />}
    </li>
  );
}
