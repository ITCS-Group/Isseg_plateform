"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { EtatReclamationsLot, ReclamationNotesDetail } from "@/lib/types/notes-etudiant";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage, useResource } from "@/app/bibliotheque/_lib/useResource";
import { MotifForm } from "./MotifForm";

/**
 * Dépôt d'une réclamation sur un cours publié. L'état de la période n'est lu
 * qu'à l'ouverture, pour ne pas ajouter un appel par cours affiché.
 */
export function ReclamationSection({
  lotId,
  onCreated,
  onCancel,
}: {
  lotId: string;
  onCreated: (reclamation: ReclamationNotesDetail) => void;
  onCancel: () => void;
}) {
  const { accessToken } = useAuthStore();
  const etat = useResource<EtatReclamationsLot>(`/reclamations-notes/lots/${lotId}/etat`, accessToken);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function deposer(motif: string) {
    if (!accessToken) return;
    setPending(true);
    setError("");
    try {
      const creee = await apiFetch<ReclamationNotesDetail>("/reclamations-notes", {
        method: "POST",
        token: accessToken,
        body: { lotId, motif },
      });
      onCreated(creee);
    } catch (e) {
      setError(mutationErrorMessage(e));
      setPending(false);
    }
  }

  if (etat.status === "loading") return <LoadingState label="Vérification de la période de réclamation…" />;
  if (etat.status === "error" || !etat.data) return <ErrorState message={etat.error} onRetry={etat.reload} />;

  if (!etat.data.periodeOuverte) {
    return (
      <div className="mt-4 flex flex-col gap-3 rounded-xl bg-page p-3 text-sm text-navy sm:flex-row sm:items-center sm:justify-between">
        <p>La période de réclamation a pris fin le {formatDateTime(etat.data.echeance)}.</p>
        <button type="button" onClick={onCancel} className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}>
          Fermer
        </button>
      </div>
    );
  }

  return (
    <MotifForm
      id={`reclamation-${lotId}`}
      label="Motif de la réclamation"
      hint={`Précisez l'épreuve concernée. Réclamation possible jusqu'au ${formatDateTime(etat.data.echeance)}.`}
      submitLabel="Déposer la réclamation"
      pending={pending}
      error={error}
      onSubmit={deposer}
      onCancel={onCancel}
    />
  );
}
