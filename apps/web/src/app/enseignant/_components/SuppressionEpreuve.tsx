"use client";

import { useState } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";

/**
 * Retrait d'une épreuve ajoutée par erreur — DELETE /epreuves/:id. L'API refuse
 * dès qu'une note y est rattachée, quelle que soit l'année. À monter avec une
 * `key` par épreuve.
 */
export function SuppressionEpreuve({
  epreuve,
  disabled,
  onSupprimee,
  onActualiser,
}: {
  epreuve: { id: string; label: string };
  disabled: boolean;
  onSupprimee: () => void;
  /** Relit les épreuves après un refus : la liste affichée peut être périmée. */
  onActualiser: () => void;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [ouvert, setOuvert] = useState(false);

  if (!ouvert) {
    return (
      <button type="button" onClick={() => setOuvert(true)} disabled={disabled} className={SECONDARY_BUTTON_CLASS}>
        Supprimer l&rsquo;épreuve
      </button>
    );
  }

  async function supprimer() {
    if ((await run(`/epreuves/${epreuve.id}`, "DELETE")) !== null) onSupprimee();
  }

  return (
    <div className="w-full">
      <ConfirmPanel
        id="suppression-epreuve"
        title={`Supprimer l'épreuve « ${epreuve.label} » ?`}
        confirmLabel="Supprimer l'épreuve"
        pendingLabel="Suppression…"
        pending={submitting}
        tone="danger"
        onConfirm={supprimer}
        onCancel={() => {
          if (error) onActualiser();
          reset();
          setOuvert(false);
        }}
      >
        Seule une épreuve sans aucune note peut être supprimée.
      </ConfirmPanel>
      {error && <ErrorState message={error} />}
    </div>
  );
}
