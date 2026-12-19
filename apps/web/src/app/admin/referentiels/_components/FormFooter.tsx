"use client";

import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";

interface FormFooterProps {
  /** Contrôle côté client (avant tout appel). */
  validationError: string;
  /** Message de l'API (400, 404, 409…) affiché tel quel, au plus près du bouton. */
  apiError?: string;
  submitting: boolean;
  submitLabel: string;
  onCancel?: () => void;
}

/** Pied commun des formulaires de référentiel : erreurs puis actions. */
export function FormFooter({ validationError, apiError, submitting, submitLabel, onCancel }: FormFooterProps) {
  return (
    <>
      {validationError && (
        <p className="mt-4 text-sm text-status-red" role="alert">
          {validationError}
        </p>
      )}
      {apiError && <ErrorState message={apiError} />}

      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
            Annuler
          </button>
        )}
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Enregistrement…" : submitLabel}
        </button>
      </div>
    </>
  );
}
