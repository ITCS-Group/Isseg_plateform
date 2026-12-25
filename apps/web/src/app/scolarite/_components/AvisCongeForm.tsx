"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { InstanceCircuit } from "@/lib/types/conges-scolarite";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { COMMENTAIRE_AVIS_MAX } from "../_lib/conges";
import { ErreurAction } from "./ErreurAction";

/** Avis de la Scolarité, transmis ensuite à la direction — POST /circuits/instances/:id/decisions. */
export function AvisCongeForm({
  instance,
  onDone,
  onRefresh,
  refreshing,
}: {
  instance: InstanceCircuit;
  onDone: (instance: InstanceCircuit) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [avis, setAvis] = useState<"" | "FAVORABLE" | "DEFAVORABLE">("");
  const [commentaire, setCommentaire] = useState("");
  const commentaireRequis = avis === "DEFAVORABLE";
  const complet = !!avis && (!commentaireRequis || !!commentaire.trim());

  // Une autre version de l'instruction rend caduc le refus affiché.
  useEffect(() => reset(), [instance.version, reset]);

  async function donner(e: FormEvent) {
    e.preventDefault();
    if (!complet || submitting) return;
    const resultat = await run<InstanceCircuit>(`/circuits/instances/${instance.id}/decisions`, "POST", {
      version: instance.version,
      decision: avis,
      ...(commentaire.trim() ? { commentaire: commentaire.trim() } : {}),
    });
    if (resultat) onDone(resultat);
  }

  return (
    <form onSubmit={donner} className="mt-3">
      <fieldset disabled={submitting}>
        <legend className="text-sm font-medium text-navy">
          Avis de la Scolarité<span className="text-status-red"> *</span>
        </legend>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:gap-6">
          {(
            [
              ["FAVORABLE", "Favorable"],
              ["DEFAVORABLE", "Défavorable"],
            ] as const
          ).map(([valeur, libelle]) => (
            <label key={valeur} className="flex items-center gap-2 text-sm text-navy">
              <input
                type="radio"
                name="avis"
                value={valeur}
                checked={avis === valeur}
                onChange={() => setAvis(valeur)}
                className="h-4 w-4 accent-navy"
              />
              {libelle}
            </label>
          ))}
        </div>
        <div className="mt-4">
          <Field
            label="Commentaire"
            htmlFor="commentaire-avis"
            hint={commentaireRequis ? "Obligatoire pour un avis défavorable." : "Facultatif, lu par la direction."}
            required={commentaireRequis}
          >
            <textarea
              id="commentaire-avis"
              rows={3}
              required={commentaireRequis}
              maxLength={COMMENTAIRE_AVIS_MAX}
              value={commentaire}
              onChange={(e) => setCommentaire(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
      </fieldset>
      <button type="submit" disabled={submitting || !complet} className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}>
        {submitting ? "Envoi…" : "Transmettre l'avis"}
      </button>
      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} />
    </form>
  );
}
