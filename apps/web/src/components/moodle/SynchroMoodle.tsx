"use client";

import { useState } from "react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";

/** Refus que l'API formule avec le nom de son réglage, redit pour l'écran. */
const messageRefus = (error: string) =>
  error.includes("LMS_MOODLE_ACTIF") ? "La synchronisation avec Moodle est désactivée sur cette plateforme." : error;

/**
 * Renvoi d'un compte ou d'un cours à Moodle — POST /moodle/resynchroniser (ADMIN).
 * Le renvoi ne crée aucun doublon : après une réponse perdue, il peut être refait.
 */
export function SynchroMoodle({
  type,
  id,
  explication,
  onDone,
}: {
  type: "UTILISATEUR" | "COURS_CLASSE";
  id: string;
  explication: string;
  onDone?: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [envois, setEnvois] = useState<number | null>(null);

  async function relancer() {
    const r = await run<{ evenements: number }>("/moodle/resynchroniser", "POST", { type, id });
    if (!r) return;
    setEnvois(r.evenements);
    onDone?.();
  }

  if (envois !== null) {
    return (
      <SuccessMessage>
        Synchronisation demandée ({envois} envoi{envois > 1 && "s"}). Moodle se met à jour en arrière-plan ; un échec
        apparaîtrait dans la Supervision.
      </SuccessMessage>
    );
  }
  return (
    <div>
      <p className="text-sm text-navy/70">{explication}</p>
      <button
        type="button"
        onClick={() => void relancer()}
        disabled={submitting}
        className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
      >
        {submitting ? "Envoi…" : "Relancer la synchronisation"}
      </button>
      {error && <ErrorState message={messageRefus(error)} />}
    </div>
  );
}
