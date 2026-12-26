"use client";

import { useState, type FormEvent } from "react";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import type { Subvention } from "@/lib/types/subventions";
import { lireMontant, montantSaisi } from "../_lib/engagements";
import { debutTrimestre, finTrimestre, TEXTE_SUBVENTION_MAX } from "../_lib/subventions";
import { MontantField } from "./MontantField";
import { Formulaire } from "@/components/formulaire/Formulaire";

export interface ContenuSubvention {
  montantAttendu: string;
  dateEcheance: string;
  observations: string | null;
}

/** Montant attendu d'un trimestre et son échéance, à la saisie ou à la modification. */
export function SubventionForm({
  exercice,
  trimestre,
  initial,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  exercice: number;
  trimestre: number;
  initial?: Subvention;
  pending: boolean;
  error: string;
  onSubmit: (contenu: ContenuSubvention) => void;
  onCancel: () => void;
}) {
  const [saisie, setSaisie] = useState(initial ? montantSaisi(initial.montantAttendu) : "");
  const [echeance, setEcheance] = useState(initial?.dateEcheance ?? finTrimestre(exercice, trimestre));
  const [observations, setObservations] = useState(initial?.observations ?? "");
  const montant = lireMontant(saisie);
  const id = (champ: string) => `${champ}-${trimestre}`;

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (!montant || pending) return;
    onSubmit({ montantAttendu: montant, dateEcheance: echeance, observations: observations.trim() || null });
  }

  return (
    <Formulaire onSubmit={enregistrer} className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <MontantField id={id("attendu")} label="Montant attendu (GNF)" value={saisie} onChange={setSaisie} />
        <Field label="Attendu au plus tard le" htmlFor={id("echeance")} required hint="Passé ce jour, le trimestre est en retard.">
          <input
            id={id("echeance")}
            type="date"
            required
            min={debutTrimestre(exercice, trimestre)}
            value={echeance}
            onChange={(e) => setEcheance(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Observations" htmlFor={id("observations")}>
          <textarea
            id={id("observations")}
            rows={2}
            maxLength={TEXTE_SUBVENTION_MAX}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      {error && <ErrorState message={error} />}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
      </div>
    </Formulaire>
  );
}
