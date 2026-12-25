"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { telechargerFichier } from "@/lib/fichiers";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";

/** Téléchargement d'un document officiel, nommé d'après son numéro. */
export function BoutonPdf({ fichierId, numero }: { fichierId: string; numero: string }) {
  const { accessToken } = useAuthStore();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function telecharger() {
    if (!accessToken) return;
    setPending(true);
    setError("");
    try {
      await telechargerFichier(fichierId, `${numero.replace(/[^\w.-]+/g, "-")}.pdf`, accessToken);
    } catch (e) {
      setError(mutationErrorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={telecharger}
        disabled={pending}
        aria-label={`Télécharger le document ${numero}`}
        className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}
      >
        <Download size={16} strokeWidth={1.75} aria-hidden="true" />
        {pending ? "Téléchargement…" : "Télécharger"}
      </button>
      {error && (
        <p className="mt-1 break-words text-xs text-status-red" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
