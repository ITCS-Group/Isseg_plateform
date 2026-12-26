"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toDateInputValue } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { MontantField } from "@/app/finance/_components/MontantField";
import { lireMontant } from "@/app/finance/_lib/engagements";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import type { Marche, MarcheDetail } from "@/lib/types/marches";
import { API_MARCHES, ETAPE_SUIVANTE, TEXTE_ETAPE_MAX, TITULAIRE_MAX } from "../_lib/marches";
import { LIBELLE_MAX } from "../_lib/plans";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Étape suivante d'un marché en cours, échec de la passation ou annulation. Aucun retour en arrière n'existe. */
export function ActionsMarche({
  marche: m,
  onDone,
  onRefresh,
  refreshing,
}: {
  marche: MarcheDetail;
  onDone: (message: string, resultat: Marche) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<"avancer" | "infructueux" | "annulation" | null>(null);
  const [date, setDate] = useState("");
  const [titulaire, setTitulaire] = useState("");
  const [saisie, setSaisie] = useState("");
  const [reference, setReference] = useState("");
  const [observations, setObservations] = useState("");

  // Une autre version du marché rend caducs le refus affiché et l'étape en cours de saisie.
  useEffect(() => {
    reset();
    setMode(null);
    setObservations("");
  }, [m.version, reset]);

  const etape = ETAPE_SUIVANTE[m.statut];
  if (!etape) return null;
  const attribution = m.statut === "EN_PASSATION";
  const montant = lireMontant(saisie);

  async function agir(route: string, fait: string, corps: object) {
    const r = await run<Marche>(`${API_MARCHES}/${m.id}/${route}`, "POST", { version: m.version, ...corps });
    if (r) onDone(fait, r);
  }

  function choisir(suivant: typeof mode) {
    reset();
    setMode(suivant);
  }

  function avancer(e: FormEvent) {
    e.preventDefault();
    if (!etape || submitting || (attribution && !montant)) return;
    agir(etape.route, etape.fait, {
      observations: observations.trim() || undefined,
      ...(etape.date ? { [etape.date.champ]: date || undefined } : {}),
      ...(attribution
        ? { titulaire: titulaire.trim(), montantAttribue: montant, reference: reference.trim() || undefined }
        : {}),
    });
  }

  return (
    <section aria-labelledby="titre-actions" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-actions" className="text-base font-semibold text-navy">
        Prochaine étape
      </h2>
      {mode === null && (
        <>
          <p className="mt-1 text-sm text-navy/70">{etape.intro}</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              onClick={() => {
                setDate(etape.date?.aujourdhui ? toDateInputValue(new Date().toISOString()) : "");
                choisir("avancer");
              }}
              className={PRIMARY_BUTTON_CLASS}
            >
              {etape.bouton}
            </button>
            {attribution && (
              <button type="button" onClick={() => choisir("infructueux")} className={SECONDARY_BUTTON_CLASS}>
                Déclarer infructueux
              </button>
            )}
            <button type="button" onClick={() => choisir("annulation")} className={DANGER_BUTTON_CLASS}>
              Annuler le marché
            </button>
          </div>
        </>
      )}
      {mode === "avancer" && (
        <Formulaire onSubmit={avancer} className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
          <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
            {attribution && (
              <>
                <Field label="Attributaire" htmlFor="titulaire" required wide>
                  <input
                    id="titulaire"
                    required
                    maxLength={TITULAIRE_MAX}
                    autoComplete="off"
                    value={titulaire}
                    onChange={(e) => setTitulaire(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </Field>
                <MontantField id="montant-attribue" label="Montant attribué (GNF)" value={saisie} onChange={setSaisie} />
              </>
            )}
            {etape.date && (
              <Field
                label={etape.date.label}
                htmlFor="date-etape"
                required={etape.date.aujourdhui}
                hint={etape.date.hint}
              >
                <input
                  id="date-etape"
                  type="date"
                  required={etape.date.aujourdhui}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>
            )}
            {attribution && !m.reference && (
              <Field label="Référence officielle" htmlFor="reference" hint="Facultatif. Elle ne se modifie plus ensuite.">
                <input
                  id="reference"
                  maxLength={LIBELLE_MAX}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>
            )}
            <Field label="Observations" htmlFor="observations-etape" wide>
              <textarea
                id="observations-etape"
                rows={2}
                maxLength={TEXTE_ETAPE_MAX}
                value={observations}
                onChange={(e) => setObservations(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
          </fieldset>
          <p className="mt-3 text-sm text-navy/70">Une étape franchie ne se reprend pas.</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
              {submitting ? "Envoi…" : etape.confirmer}
            </button>
            <button type="button" onClick={() => choisir(null)} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
              Revenir
            </button>
          </div>
        </Formulaire>
      )}
      {(mode === "infructueux" || mode === "annulation") && (
        <MotifForm
          key={mode}
          id="motif-marche"
          label={mode === "infructueux" ? "Pourquoi la passation est-elle infructueuse ?" : "Motif de l'annulation"}
          hint="Définitif. Un nouveau marché pourra être ouvert depuis le plan."
          max={TEXTE_ETAPE_MAX}
          submitLabel={mode === "infructueux" ? "Confirmer l'échec de la passation" : "Confirmer l'annulation"}
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) =>
            agir(mode, mode === "infructueux" ? "Passation déclarée infructueuse." : "Marché annulé.", { motif })
          }
          onCancel={() => choisir(null)}
        />
      )}
      <ErreurAction
        // Refus que l'API formule avec ses statuts internes : le marché a déjà avancé.
        message={
          error.startsWith("Un marché au statut")
            ? "Ce marché a changé entre-temps. Actualisez-le pour voir où il en est."
            : error
        }
        onRefresh={onRefresh}
        refreshing={refreshing}
        label="Actualiser le marché"
      />
    </section>
  );
}
