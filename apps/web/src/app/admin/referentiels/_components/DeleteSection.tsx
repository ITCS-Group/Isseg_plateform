"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { DANGER_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { ConfirmPanel } from "./ConfirmPanel";

interface DeleteSectionProps {
  /** Chemin API de la ressource, ex. `/departements/<id>`. */
  apiPath: string;
  /** Page de liste vers laquelle revenir après suppression. */
  redirectTo: string;
  /** Désignation de l'élément dans la question de confirmation, ex. `le département « SEDU »`. */
  subject: string;
  /** Rappel des cas de refus côté API (élément encore référencé…). */
  warning: string;
  /** Si renseigné, la suppression est désactivée et ce motif est affiché. */
  disabledReason?: string;
}

/**
 * Zone de suppression d'une fiche : bouton, confirmation explicite, puis
 * DELETE. Les refus de l'API (409 « encore référencé », année active…) sont
 * affichés tels quels, sous l'action.
 */
export function DeleteSection({ apiPath, redirectTo, subject, warning, disabledReason }: DeleteSectionProps) {
  const { accessToken } = useAuthStore();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleDelete() {
    if (!accessToken) return;
    setPending(true);
    setError("");
    try {
      await apiFetch<void>(apiPath, { method: "DELETE", token: accessToken });
      router.push(redirectTo);
    } catch (e) {
      setError(mutationErrorMessage(e));
      setPending(false);
      setConfirming(false);
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-status-red/20 bg-white p-4 md:p-6" aria-labelledby="delete-section-title">
      <h2 id="delete-section-title" className="text-base font-semibold text-navy">
        Suppression
      </h2>
      <p className="mt-1 text-sm text-navy/60">{disabledReason ?? warning}</p>

      {!confirming && (
        <button
          type="button"
          onClick={() => {
            setError("");
            setConfirming(true);
          }}
          disabled={!!disabledReason || pending}
          className={`${DANGER_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
        >
          <Trash2 size={16} strokeWidth={1.75} />
          Supprimer
        </button>
      )}

      {confirming && (
        <ConfirmPanel
          id="confirm-delete"
          tone="danger"
          title={`Supprimer définitivement ${subject} ?`}
          confirmLabel="Confirmer la suppression"
          pendingLabel="Suppression…"
          pending={pending}
          onConfirm={handleDelete}
          onCancel={() => setConfirming(false)}
        >
          {warning} Cette action est journalisée et ne peut pas être annulée.
        </ConfirmPanel>
      )}

      {error && <ErrorState message={error} />}
    </section>
  );
}
