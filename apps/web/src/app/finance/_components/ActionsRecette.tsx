"use client";

import { useEffect, useState, type FormEvent } from "react";
import { changedFields, toDateInputValue } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import type { ContenuOrdreRecettes, OrdreRecettes, OrdreRecettesDetail } from "@/lib/types/recettes";
import { formatMontant } from "../_lib/engagements";
import { API_RECETTES, aSaisi, LIMITES_RECETTE, recouvreRecettes, saisitRecettes } from "../_lib/recettes";
import { OrdreRecettesForm } from "./OrdreRecettesForm";
import { Formulaire } from "@/components/formulaire/Formulaire";

type Mode = "modification" | "emission" | "recouvrement" | "annulation";

/** Actions possibles sur un ordre en brouillon ou émis : la DAF le tient, l'agence comptable constate le recouvrement. */
export function ActionsRecette({
  ordre: o,
  userId,
  roles,
  onDone,
  onRefresh,
  refreshing,
}: {
  ordre: OrdreRecettesDetail;
  userId: string;
  roles: readonly string[];
  onDone: (message: string, resultat: Partial<OrdreRecettesDetail>) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<Mode | null>(null);
  const [date, setDate] = useState("");
  const [reference, setReference] = useState("");

  // Une autre version de l'ordre rend caducs le refus affiché et l'action en cours.
  useEffect(() => {
    reset();
    setMode(null);
  }, [o.version, reset]);

  const brouillon = o.statut === "BROUILLON";
  const saisit = saisitRecettes(roles);
  const recouvre = !brouillon && recouvreRecettes(roles);
  if (!saisit && !recouvre) return null;
  const bloque = recouvre && aSaisi(o, userId);
  const base = `${API_RECETTES}/${o.id}`;

  // Refus que l'API formule avec ses statuts internes : l'ordre a déjà avancé.
  const erreur = error.startsWith("Un ordre au statut")
    ? "Cet ordre a changé entre-temps. Actualisez-le pour voir où il en est."
    : error;

  function choisir(suivant: Mode | null) {
    reset();
    setMode(suivant);
  }

  async function agir(action: string, message: (r: OrdreRecettes) => string, corps: object = {}) {
    const resultat = await run<OrdreRecettes>(`${base}/${action}`, "POST", { version: o.version, ...corps });
    if (resultat) onDone(message(resultat), resultat);
  }

  async function modifier(contenu: ContenuOrdreRecettes) {
    const { objet, origine, debiteur, montant, exercice, imputationBudgetaire, observations } = o;
    const avant = { objet, origine, debiteur, montant, exercice, imputationBudgetaire, observations };
    // L'API refuse une modification sans changement ; « 100 » et « 100.00 » sont le même montant.
    const memeMontant = formatMontant(contenu.montant) === formatMontant(montant);
    const change = changedFields(avant, { ...contenu, montant: memeMontant ? montant : contenu.montant });
    if (Object.keys(change).length === 0) return choisir(null);
    const resultat = await run<OrdreRecettesDetail>(base, "PATCH", { version: o.version, ...change });
    if (resultat) onDone("Ordre modifié.", resultat);
  }

  function recouvrer(e: FormEvent) {
    e.preventDefault();
    agir("recouvrement", () => "Recouvrement constaté.", {
      dateRecouvrement: date,
      reference: reference.trim() || undefined,
    });
  }

  return (
    <section aria-labelledby="titre-actions" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-actions" className="text-base font-semibold text-navy">
        {brouillon ? "Préparer l'ordre" : "Recouvrement"}
      </h2>

      {mode === null && (
        <>
          <p className="mt-1 text-sm text-navy/70">
            {brouillon
              ? "Relisez le contenu et joignez les pièces, puis émettez l'ordre."
              : bloque
                ? "Vous avez saisi ou émis cet ordre : une autre personne doit constater le recouvrement."
                : recouvre
                  ? "Constatez le recouvrement une fois les fonds reçus."
                  : "L'agence comptable constatera le recouvrement."}
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {brouillon && (
              <>
                <button type="button" onClick={() => choisir("emission")} className={PRIMARY_BUTTON_CLASS}>
                  Émettre l&rsquo;ordre
                </button>
                <button type="button" onClick={() => choisir("modification")} className={SECONDARY_BUTTON_CLASS}>
                  Modifier le contenu
                </button>
              </>
            )}
            {recouvre && !bloque && (
              <button
                type="button"
                onClick={() => {
                  setDate(toDateInputValue(new Date().toISOString()));
                  choisir("recouvrement");
                }}
                className={PRIMARY_BUTTON_CLASS}
              >
                Constater le recouvrement
              </button>
            )}
            {saisit && (
              <button type="button" onClick={() => choisir("annulation")} className={DANGER_BUTTON_CLASS}>
                Annuler l&rsquo;ordre
              </button>
            )}
          </div>
        </>
      )}

      {mode === "emission" && (
        <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <p className="text-sm text-navy">
            Émettre un ordre de {formatMontant(o.montant)} pour l&rsquo;exercice {o.exercice} ? Il reçoit un numéro
            officiel et ne se modifie plus. La Direction et l&rsquo;agence comptable sont prévenues.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => agir("emission", (r) => `Ordre ${r.numero} émis.`)}
              disabled={submitting}
              className={PRIMARY_BUTTON_CLASS}
            >
              {submitting ? "Envoi…" : "Confirmer l'émission"}
            </button>
            <button type="button" onClick={() => choisir(null)} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
              Revenir
            </button>
          </div>
        </div>
      )}

      {mode === "modification" && (
        <OrdreRecettesForm
          initial={o}
          submitLabel="Enregistrer"
          pending={submitting}
          error=""
          onSubmit={modifier}
          onCancel={() => choisir(null)}
        />
      )}

      {mode === "recouvrement" && (
        <Formulaire onSubmit={recouvrer} className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
            <Field label="Date de réception des fonds" htmlFor="date-recouvrement" required>
              <input
                id="date-recouvrement"
                type="date"
                required
                max={toDateInputValue(new Date().toISOString())}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Référence du versement" htmlFor="reference" hint="Facultatif : avis de crédit, virement.">
              <input
                id="reference"
                maxLength={LIMITES_RECETTE.reference}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
          </fieldset>
          <p className="mt-3 text-sm text-navy">
            {formatMontant(o.montant)} reçus en totalité ? Le constat est définitif.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
              {submitting ? "Envoi…" : "Confirmer le recouvrement"}
            </button>
            <button type="button" onClick={() => choisir(null)} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
              Revenir
            </button>
          </div>
        </Formulaire>
      )}

      {mode === "annulation" && (
        <MotifForm
          id="motif-annulation"
          label="Motif de l'annulation"
          hint={
            brouillon
              ? "Définitif. Le motif reste dans l'historique."
              : "Définitif. La Direction et l'agence comptable reçoivent le motif."
          }
          max={LIMITES_RECETTE.motif}
          submitLabel="Confirmer l'annulation"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => agir("annulation", () => "Ordre annulé.", { motif })}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction message={erreur} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser l'ordre" />
    </section>
  );
}
