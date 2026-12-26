"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import type { NouveauSignalement, TypeSignalement } from "@/lib/types/signalements";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { CHAMPS_ETAT_CIVIL, DESCRIPTION_MAX, VALEUR_MAX } from "../_lib/signalements";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface SignalementFormProps {
  /** Textes adressés à l'étudiant, ou à l'agent qui saisit pour lui. */
  textes: { type: string; etatCivil: string; bourse: string; attendueHint: string; envoyer: string };
  /** Champs placés avant le contenu (choix de l'étudiant par l'agent). */
  children?: ReactNode;
  /** Faux tant que ces champs ne sont pas remplis. */
  pret?: boolean;
  pending: boolean;
  error: string;
  onSubmit: (contenu: NouveauSignalement) => void;
}

/** Contenu d'un signalement, déposé par l'étudiant ou ouvert par la Scolarité. */
export function SignalementForm({
  textes,
  children,
  pret = true,
  pending,
  error,
  onSubmit,
}: SignalementFormProps) {
  const [type, setType] = useState<TypeSignalement | "">("");
  const [champ, setChamp] = useState("");
  const [constatee, setConstatee] = useState("");
  const [attendue, setAttendue] = useState("");
  const [description, setDescription] = useState("");

  const etatCivil = type === "ETAT_CIVIL";
  const complet =
    pret &&
    !!type &&
    !!description.trim() &&
    (!etatCivil || (!!champ && !!constatee.trim() && !!attendue.trim()));

  function deposer(e: FormEvent) {
    e.preventDefault();
    if (!complet || pending) return;
    // L'API refuse un champ ou des valeurs pour une bourse : une saisie masquée n'est pas envoyée.
    onSubmit(
      etatCivil
        ? {
            type: "ETAT_CIVIL",
            champ,
            valeurConstatee: constatee.trim(),
            valeurAttendue: attendue.trim(),
            description: description.trim(),
          }
        : { type: "BOURSE", description: description.trim() },
    );
  }

  return (
    <Formulaire onSubmit={deposer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {children}
        <Field label={textes.type} htmlFor="type-signalement" required wide>
          <select
            id="type-signalement"
            required
            value={type}
            onChange={(e) => setType(e.target.value as TypeSignalement | "")}
            disabled={pending}
            className={INPUT_CLASS}
          >
            <option value="">Choisir</option>
            <option value="ETAT_CIVIL">{textes.etatCivil}</option>
            <option value="BOURSE">{textes.bourse}</option>
          </select>
        </Field>
        {etatCivil && (
          <>
            <Field label="Information erronée" htmlFor="champ-signalement" required wide>
              <select
                id="champ-signalement"
                required
                value={champ}
                onChange={(e) => setChamp(e.target.value)}
                disabled={pending}
                className={INPUT_CLASS}
              >
                <option value="">Choisir</option>
                {Object.entries(CHAMPS_ETAT_CIVIL).map(([code, libelle]) => (
                  <option key={code} value={code}>
                    {libelle}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Ce qui est écrit"
              htmlFor="valeur-constatee"
              hint="La valeur erronée, telle qu'elle apparaît."
              required
            >
              <input
                id="valeur-constatee"
                required
                maxLength={VALEUR_MAX}
                value={constatee}
                onChange={(e) => setConstatee(e.target.value)}
                disabled={pending}
                className={INPUT_CLASS}
              />
            </Field>
            <Field
              label="Ce qui devrait être écrit"
              htmlFor="valeur-attendue"
              hint={textes.attendueHint}
              required
            >
              <input
                id="valeur-attendue"
                required
                maxLength={VALEUR_MAX}
                value={attendue}
                onChange={(e) => setAttendue(e.target.value)}
                disabled={pending}
                className={INPUT_CLASS}
              />
            </Field>
          </>
        )}
        <Field
          label="Explications"
          htmlFor="description-signalement"
          hint={
            etatCivil ? "Le document concerné, les circonstances." : "Les mois concernés, les démarches déjà faites."
          }
          required
          wide
        >
          <textarea
            id="description-signalement"
            required
            rows={5}
            maxLength={DESCRIPTION_MAX}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      {error && <ErrorState message={error} />}
      <button
        type="submit"
        disabled={pending}
        className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
      >
        {pending ? "Envoi…" : textes.envoyer}
      </button>
    </Formulaire>
  );
}
