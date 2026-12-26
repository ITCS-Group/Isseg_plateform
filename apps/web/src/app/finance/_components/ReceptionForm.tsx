"use client";

import { useState, type FormEvent } from "react";
import { toDateInputValue } from "@/app/admin/referentiels/_lib/referentiels";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { OrdreRattachable } from "@/lib/types/subventions";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { lireMontant } from "../_lib/engagements";
import { REFERENCE_VERSEMENT_MAX, TEXTE_SUBVENTION_MAX } from "../_lib/subventions";
import { MontantField } from "./MontantField";
import { Formulaire } from "@/components/formulaire/Formulaire";

export interface ContenuReception {
  dateReception: string;
  montant: string;
  ordreRecettesId?: string;
  reference?: string;
  observations?: string;
}

/** Versement reçu, total ou partiel, relié si possible à son ordre de recettes. */
export function ReceptionForm({
  exercice,
  pending,
  onSubmit,
  onCancel,
}: {
  exercice: number;
  pending: boolean;
  onSubmit: (contenu: ContenuReception) => void;
  onCancel: () => void;
}) {
  const { accessToken } = useAuthStore();
  const ordres = usePaginatedFetch<OrdreRattachable>("/ordres-recettes", {
    token: accessToken,
    limit: 100,
    params: { origine: "SUBVENTION_ETAT", exercice: String(exercice) },
    enabled: !!accessToken,
  });
  const aujourdhui = toDateInputValue(new Date().toISOString());
  const [saisie, setSaisie] = useState("");
  const [date, setDate] = useState(aujourdhui);
  const [ordreId, setOrdreId] = useState("");
  const [reference, setReference] = useState("");
  const [observations, setObservations] = useState("");
  const montant = lireMontant(saisie);
  // L'API ne rattache qu'un ordre émis ou recouvré.
  const choix = (ordres.data ?? []).filter((o) => o.statut === "EMIS" || o.statut === "RECOUVRE");

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (!montant || pending) return;
    onSubmit({
      dateReception: date,
      montant,
      ordreRecettesId: ordreId || undefined,
      reference: reference.trim() || undefined,
      observations: observations.trim() || undefined,
    });
  }

  return (
    <Formulaire onSubmit={enregistrer} className="mt-4 rounded-xl border border-navy/10 bg-page p-3">
      <fieldset disabled={pending} className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
        <MontantField id="montant-recu" label="Montant reçu (GNF)" value={saisie} onChange={setSaisie} />
        <Field label="Reçu le" htmlFor="date-reception" required>
          <input
            id="date-reception"
            type="date"
            required
            max={aujourdhui}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Ordre de recettes"
          htmlFor="ordre-reception"
          hint={`Facultatif : ordres de subvention émis pour ${exercice}.`}
        >
          <select
            id="ordre-reception"
            value={ordreId}
            onChange={(e) => setOrdreId(e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="">
              {ordres.status === "loading" ? "Chargement…" : choix.length === 0 ? "Aucun ordre disponible" : "Aucun"}
            </option>
            {choix.map((o) => (
              <option key={o.id} value={o.id}>
                {o.numero} : {o.objet}
              </option>
            ))}
          </select>
          {ordres.status === "error" && (
            <p className="mt-1 text-xs text-status-red" role="alert">
              {ordres.error}{" "}
              <button type="button" onClick={ordres.refetch} className="font-medium underline">
                Réessayer
              </button>
            </p>
          )}
        </Field>
        <Field label="Référence du versement" htmlFor="reference-reception" hint="Facultatif : avis de crédit, virement.">
          <input
            id="reference-reception"
            maxLength={REFERENCE_VERSEMENT_MAX}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Observations" htmlFor="observations-reception" wide>
          <textarea
            id="observations-reception"
            rows={2}
            maxLength={TEXTE_SUBVENTION_MAX}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Enregistrement…" : "Enregistrer le versement"}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
      </div>
    </Formulaire>
  );
}
