"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import type { LignePlan, Marche } from "@/lib/types/marches";
import { API_MARCHES, PAGE_MARCHES } from "../_lib/marches";
import { LIBELLE_MAX } from "../_lib/plans";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Ouverture du marché d'une ligne du plan — POST /marches. L'API n'en admet qu'un en cours par ligne. */
export function OuvrirMarche({ ligne: l, onRefresh }: { ligne: LignePlan; onRefresh: () => void }) {
  const router = useRouter();
  const { submitting, error, run, reset } = useSubmit();
  const [ouvert, setOuvert] = useState(false);
  const [reference, setReference] = useState("");

  async function ouvrir(e: FormEvent) {
    e.preventDefault();
    const marche = await run<Marche>(API_MARCHES, "POST", {
      ligneId: l.id,
      reference: reference.trim() || undefined,
    });
    if (marche) router.push(`${PAGE_MARCHES}/${marche.id}`);
  }

  if (!ouvert) {
    return (
      <button
        type="button"
        onClick={() => setOuvert(true)}
        aria-label={`Ouvrir le marché de la ligne ${l.numeroLigne}`}
        className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
      >
        {l.marche ? "Ouvrir un nouveau marché" : "Ouvrir le marché"}
      </button>
    );
  }
  return (
    <Formulaire onSubmit={ouvrir} className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
      <Field
        label="Référence officielle"
        htmlFor={`reference-${l.id}`}
        hint="Facultatif : elle peut aussi se saisir à l'attribution. Elle ne se modifie plus ensuite."
      >
        <input
          id={`reference-${l.id}`}
          maxLength={LIBELLE_MAX}
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          disabled={submitting}
          className={INPUT_CLASS}
        />
      </Field>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Ouverture…" : "Confirmer l'ouverture"}
        </button>
        <button
          type="button"
          onClick={() => {
            reset();
            setOuvert(false);
          }}
          disabled={submitting}
          className={SECONDARY_BUTTON_CLASS}
        >
          Annuler
        </button>
      </div>
      <ErreurAction
        message={
          error.startsWith("La ligne porte déjà") ? "Un marché est déjà ouvert pour cette ligne. Actualisez le plan." : error
        }
        onRefresh={onRefresh}
        refreshing={false}
        label="Actualiser le plan"
      />
    </Formulaire>
  );
}
