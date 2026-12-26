"use client";

import { useState, type FormEvent } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import type {
  AuthentificationDetail,
  ComparaisonDiplome,
  ResultatAuthentification,
} from "@/lib/types/authentifications";
import { CODES_RESULTAT, MOTIF_MAX, MOTIF_MIN, REFERENCE_ARCHIVE_MAX, RESULTATS } from "./authentifications";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Conclusion, ou classement sans suite. Les deux sont définitifs. */
export function ConclusionForm({
  demande: d,
  comparaison,
  onDone,
  onRefresh,
  refreshing,
}: {
  demande: AuthentificationDetail;
  /** Diplôme de la plateforme comparé, s'il y en a un. */
  comparaison: ComparaisonDiplome | null;
  onDone: (suivante: AuthentificationDetail, message: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  // Refus que l'API formule avec ses statuts internes : la demande a déjà avancé.
  const erreur = error.startsWith("La demande est close")
    ? "Cette demande a été close entre-temps. Actualisez la demande pour voir sa conclusion."
    : error;
  const [resultat, setResultat] = useState<ResultatAuthentification | "">("");
  const [origineChoisie, setOrigineChoisie] = useState<"plateforme" | "registre" | "aucune" | "">("");
  const [reference, setReference] = useState("");
  const [motif, setMotif] = useState("");
  const [mode, setMode] = useState<"confirmer" | "classer" | null>(null);

  // Un choix qui n'est plus proposé est à refaire.
  const origine =
    (origineChoisie === "plateforme" && !comparaison) || (origineChoisie === "aucune" && resultat !== "FAUX")
      ? ""
      : origineChoisie;
  const ecarts = origine === "plateforme" && comparaison ? comparaison.champs.some((c) => c.concorde === false) : false;
  // Règle de l'API : seul un diplôme authentique sans écart se conclut sans motif.
  const motifRequis = resultat !== "AUTHENTIQUE" || ecarts;
  const base = `/authentifications-diplomes/${d.id}`;

  function continuer(e: FormEvent) {
    e.preventDefault();
    reset();
    setMode("confirmer");
  }

  async function conclure() {
    const suivante = await run<AuthentificationDetail>(`${base}/conclusion`, "POST", {
      version: d.version,
      resultat,
      diplomeId: origine === "plateforme" ? comparaison?.diplomeId : undefined,
      referenceArchive: origine === "registre" ? reference.trim() : undefined,
      motif: motif.trim() || undefined,
    });
    if (suivante) onDone(suivante, "Conclusion enregistrée.");
  }

  async function classer(motifClassement: string) {
    const suivante = await run<AuthentificationDetail>(`${base}/classement`, "POST", {
      version: d.version,
      motif: motifClassement,
    });
    if (suivante) onDone(suivante, "Demande classée sans suite.");
  }

  function fermer() {
    reset();
    setMode(null);
  }

  return (
    <section aria-labelledby="titre-conclusion" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-conclusion" className="text-base font-semibold text-navy">
        Conclusion
      </h2>

      {mode !== "classer" && (
        <Formulaire onSubmit={continuer}>
          <fieldset disabled={mode === "confirmer"} className="mt-3 min-w-0 space-y-4">
            <Field label="Résultat" htmlFor="resultat" required>
              <select
                id="resultat"
                required
                value={resultat}
                onChange={(e) => setResultat(e.target.value as ResultatAuthentification)}
                className={INPUT_CLASS}
              >
                <option value="" disabled>
                  Choisir…
                </option>
                {CODES_RESULTAT.map((r) => (
                  <option key={r} value={r}>
                    {RESULTATS[r].label}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Diplôme d'origine"
              htmlFor="origine"
              required
              hint={comparaison ? undefined : "Pour désigner un diplôme de la plateforme, comparez-le d'abord ci-dessus."}
            >
              <select
                id="origine"
                required
                value={origine}
                onChange={(e) => setOrigineChoisie(e.target.value as typeof origineChoisie)}
                className={INPUT_CLASS}
              >
                <option value="" disabled>
                  Choisir…
                </option>
                {comparaison && (
                  <option value="plateforme">Diplôme comparé : {comparaison.numero ?? "sans numéro"}</option>
                )}
                <option value="registre">Diplôme inscrit au registre papier</option>
                {resultat === "FAUX" && <option value="aucune">Aucun diplôme retrouvé</option>}
              </select>
            </Field>
            {origine === "registre" && (
              <Field label="Référence au registre papier" htmlFor="reference" required>
                <input
                  id="reference"
                  required
                  maxLength={REFERENCE_ARCHIVE_MAX}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>
            )}
            <Field
              label="Motif"
              htmlFor="motif"
              required={motifRequis}
              hint={motifRequis ? "Ce que vous avez constaté." : "Facultatif pour un diplôme authentique sans différence."}
            >
              <textarea
                id="motif"
                rows={4}
                required={motifRequis}
                minLength={MOTIF_MIN}
                maxLength={MOTIF_MAX}
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
          </fieldset>
          {mode === null && (
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button type="submit" className={PRIMARY_BUTTON_CLASS}>
                Continuer
              </button>
              <button type="button" onClick={() => setMode("classer")} className={DANGER_BUTTON_CLASS}>
                Classer sans suite
              </button>
            </div>
          )}
        </Formulaire>
      )}

      {mode === "confirmer" && resultat && (
        <>
          <ConfirmPanel
            id="conclusion"
            title={`Conclure « ${RESULTATS[resultat].label} » pour le diplôme de ${d.prenom} ${d.nom} ?`}
            confirmLabel="Enregistrer la conclusion"
            pendingLabel="Enregistrement…"
            pending={submitting}
            tone="primary"
            onConfirm={conclure}
            onCancel={fermer}
          >
            La conclusion est définitive : une erreur demanderait d&rsquo;enregistrer une nouvelle demande.
          </ConfirmPanel>
          <ErreurAction message={erreur} onRefresh={onRefresh} refreshing={refreshing} />
        </>
      )}
      {mode === "classer" && (
        <>
          <MotifForm
            id="motif-classement"
            label="Pourquoi classer la demande sans suite ?"
            hint="Demande retirée, diplôme illisible, diplôme annulé… Aucun résultat n'est rendu et ce choix est définitif."
            min={MOTIF_MIN}
            max={MOTIF_MAX}
            submitLabel="Classer sans suite"
            pending={submitting}
            error=""
            onSubmit={classer}
            onCancel={fermer}
          />
          <ErreurAction message={erreur} onRefresh={onRefresh} refreshing={refreshing} />
        </>
      )}
    </section>
  );
}
