"use client";

import { useState } from "react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { ChampMotDePasse } from "@/components/formulaire/ChampMotDePasse";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

/** Nouveau mot de passe d'un compte — PATCH /utilisateurs/:id/password (ADMIN). */
export function NouveauMotDePasse({
  utilisateurId,
  nom,
  onDone,
  onCancel,
}: {
  utilisateurId: string;
  nom: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [motDePasse, setMotDePasse] = useState("");
  const [confirmation, setConfirmation] = useState("");

  async function enregistrer() {
    if (submitting) return;
    const compte = await run<unknown>(`/utilisateurs/${utilisateurId}/password`, "PATCH", {
      nouveauMotDePasse: motDePasse,
    });
    if (compte !== null) onDone();
  }

  return (
    <Formulaire onSubmit={() => void enregistrer()}>
      <p className="text-sm font-medium text-navy">Nouveau mot de passe de {nom}</p>
      <div className="mt-3 grid grid-cols-1 gap-3">
        <ChampMotDePasse
          id="nouveau-mot-de-passe"
          label="Nouveau mot de passe"
          value={motDePasse}
          onChange={setMotDePasse}
          regles
          disabled={submitting}
        />
        <ChampMotDePasse
          id="nouveau-confirmation"
          label="Confirmer le mot de passe"
          value={confirmation}
          onChange={setConfirmation}
          disabled={submitting}
        />
        <Exigence
          pour="nouveau-confirmation"
          manque={!!confirmation && confirmation !== motDePasse}
          message="Les deux mots de passe sont différents."
        />
      </div>
      {error && <ErrorState message={error} />}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Enregistrement…" : "Changer le mot de passe"}
        </button>
        <button type="button" onClick={onCancel} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
      </div>
    </Formulaire>
  );
}
