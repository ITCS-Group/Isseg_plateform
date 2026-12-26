"use client";

import { useState, type FormEvent } from "react";
import { useAuthStore } from "@/lib/auth";
import type { ContenuCourrier, RegistreCourrier } from "@/lib/types/courriers";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { aujourdhui } from "@/app/scolarite/_lib/inscriptions";
import { libelleRubrique, REGISTRES } from "../_lib/courriers";

/** Miroirs des limites de CreerCourrierDto et CorrigerCourrierDto (API). */
const OBJET_MAX = 500;
const CORRESPONDANT_MAX = 300;
const NUMERO_ORIGINE_MAX = 100;
const OBSERVATIONS_MAX = 1000;
export const MOTIF_COURRIER_MAX = 500;

interface CourrierFormProps {
  registre: RegistreCourrier;
  /** Courrier à corriger : un motif est alors exigé. */
  initial?: ContenuCourrier;
  submitLabel: string;
  pending: boolean;
  error: string;
  onSubmit: (contenu: ContenuCourrier, motif: string) => void;
  onCancel?: () => void;
}

/** Contenu d'un enregistrement ; les champs suivent le registre. */
export function CourrierForm({
  registre,
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: CourrierFormProps) {
  const { accessToken } = useAuthStore();
  const rubriques = useResource<{ rubriques: string[] }>("/courriers/rubriques", accessToken);
  const [rubrique, setRubrique] = useState(initial?.rubrique ?? "");
  const [objet, setObjet] = useState(initial?.objet ?? "");
  const [correspondant, setCorrespondant] = useState(initial?.correspondant ?? "");
  const [numeroOrigine, setNumeroOrigine] = useState(initial?.numeroOrigine ?? "");
  const [dateCourrier, setDateCourrier] = useState(initial?.dateCourrier ?? "");
  const [observations, setObservations] = useState(initial?.observations ?? "");
  const [motif, setMotif] = useState("");

  const libelleCorrespondant = REGISTRES[registre].correspondant;
  // Le registre peut changer pendant la saisie : seuls ses champs sont envoyés.
  const contenu: ContenuCourrier = {
    rubrique,
    objet: objet.trim(),
    correspondant: (libelleCorrespondant && correspondant.trim()) || null,
    numeroOrigine: (registre === "ARRIVEE" && numeroOrigine.trim()) || null,
    dateCourrier: dateCourrier || null,
    observations: observations.trim() || null,
  };
  const inchange =
    !!initial && (Object.keys(contenu) as (keyof ContenuCourrier)[]).every((c) => contenu[c] === initial[c]);
  const complet =
    !!rubrique &&
    !!contenu.objet &&
    (!libelleCorrespondant || !!contenu.correspondant) &&
    (!initial || (!!motif.trim() && !inchange));

  const proposees = rubriques.data?.rubriques ?? [];
  // Une rubrique retirée de la configuration reste celle du courrier déjà enregistré.
  const choix =
    initial && !proposees.includes(initial.rubrique) ? [initial.rubrique, ...proposees] : proposees;

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (complet && !pending) onSubmit(contenu, motif.trim());
  }

  return (
    <form onSubmit={enregistrer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Rubrique" htmlFor="rubrique" required>
          <select
            id="rubrique"
            required
            value={rubrique}
            onChange={(e) => setRubrique(e.target.value)}
            disabled={pending || !rubriques.data}
            className={INPUT_CLASS}
          >
            <option value="">{rubriques.status === "loading" ? "Chargement…" : "Choisir une rubrique"}</option>
            {choix.map((r) => (
              <option key={r} value={r}>
                {libelleRubrique(r)}
              </option>
            ))}
          </select>
          {rubriques.status === "error" && (
            <p className="mt-1 text-xs text-status-red" role="alert">
              {rubriques.error}{" "}
              <button type="button" onClick={rubriques.reload} className="font-medium underline">
                Réessayer
              </button>
            </p>
          )}
        </Field>
        <Field label="Date portée par le document" htmlFor="date-courrier">
          <input
            id="date-courrier"
            type="date"
            max={aujourdhui()}
            value={dateCourrier}
            onChange={(e) => setDateCourrier(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Objet" htmlFor="objet" required wide>
          <textarea
            id="objet"
            required
            rows={2}
            maxLength={OBJET_MAX}
            value={objet}
            onChange={(e) => setObjet(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        {libelleCorrespondant && (
          <Field label={libelleCorrespondant} htmlFor="correspondant" required wide={registre === "DEPART"}>
            <input
              id="correspondant"
              required
              maxLength={CORRESPONDANT_MAX}
              autoComplete="off"
              value={correspondant}
              onChange={(e) => setCorrespondant(e.target.value)}
              disabled={pending}
              className={INPUT_CLASS}
            />
          </Field>
        )}
        {registre === "ARRIVEE" && (
          <Field label="Numéro d'origine" htmlFor="numero-origine" hint="Numéro porté par le courrier reçu.">
            <input
              id="numero-origine"
              maxLength={NUMERO_ORIGINE_MAX}
              autoComplete="off"
              value={numeroOrigine}
              onChange={(e) => setNumeroOrigine(e.target.value)}
              disabled={pending}
              className={INPUT_CLASS}
            />
          </Field>
        )}
        <Field label="Observations" htmlFor="observations" wide>
          <textarea
            id="observations"
            rows={3}
            maxLength={OBSERVATIONS_MAX}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        {initial && (
          <Field
            label="Motif de la correction"
            htmlFor="motif-correction"
            hint="Conservé dans l'historique, avec les anciennes valeurs."
            required
            wide
          >
            <textarea
              id="motif-correction"
              required
              rows={2}
              maxLength={MOTIF_COURRIER_MAX}
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              disabled={pending}
              className={INPUT_CLASS}
            />
          </Field>
        )}
      </div>
      {error && <ErrorState message={error} />}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending || !complet} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Enregistrement…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
            Revenir
          </button>
        )}
      </div>
    </form>
  );
}
