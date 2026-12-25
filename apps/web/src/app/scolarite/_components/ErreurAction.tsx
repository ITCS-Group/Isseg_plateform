"use client";

import { RefreshCw } from "lucide-react";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";

/**
 * Refus d'une action, saisie laissée en place : l'agent relit la fiche
 * lui-même si le refus vient d'une modification par un collègue.
 */
export function ErreurAction({
  message,
  onRefresh,
  refreshing,
  label = "Actualiser la demande",
}: {
  message: string;
  onRefresh: () => void;
  refreshing: boolean;
  label?: string;
}) {
  if (!message) return null;
  return (
    <>
      <ErrorState message={message} />
      <button
        type="button"
        onClick={onRefresh}
        disabled={refreshing}
        className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
      >
        <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
        {refreshing ? "Actualisation…" : label}
      </button>
    </>
  );
}
