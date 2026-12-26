"use client";

import { useState, type FormEvent } from "react";
import type { ModeleActe } from "@/lib/types/projets-actes";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { libelleRubrique } from "../_lib/courriers";
import { OBJET_PROJET_MAX, texteDuModele } from "../_lib/projets-actes";
import { TexteActe } from "./TexteActe";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Projet tiré d'un modèle : l'objet suffit, l'API reprend la rubrique et le texte du modèle. */
export function ProjetModeleForm({
  modele,
  pending,
  error,
  onSubmit,
}: {
  modele: ModeleActe;
  pending: boolean;
  error: string;
  onSubmit: (objet: string) => void;
}) {
  const [objet, setObjet] = useState("");
  const pret = !!objet.trim() && !pending;

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (pret) onSubmit(objet.trim());
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 space-y-4">
      <Field label="Objet" htmlFor="objet-projet" required>
        <textarea
          id="objet-projet"
          required
          rows={2}
          maxLength={OBJET_PROJET_MAX}
          value={objet}
          onChange={(e) => setObjet(e.target.value)}
          disabled={pending}
          className={INPUT_CLASS}
        />
      </Field>
      <div>
        <p className="text-sm font-medium text-navy">
          Texte de départ <span className="font-normal text-navy/60">({libelleRubrique(modele.rubrique)})</span>
        </p>
        <TexteActe corps={texteDuModele(modele.corps, objet.trim())} />
        <p className="mt-1 text-xs text-navy/60">Vous pourrez le compléter une fois le projet créé.</p>
      </div>
      {error && <ErrorState message={error} />}
      <button type="submit" disabled={pending} className={`${PRIMARY_BUTTON_CLASS} w-full sm:w-auto`}>
        {pending ? "Enregistrement…" : "Créer le projet"}
      </button>
    </Formulaire>
  );
}
