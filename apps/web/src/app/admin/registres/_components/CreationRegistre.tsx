"use client";

import { useState, type FormEvent } from "react";
import type { RegistreNumerotation } from "@/lib/types/registres";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import {
  CHIFFRES,
  CHIFFRES_PAR_DEFAUT,
  exempleNumero,
  LIBELLE_MAX,
  LIBELLE_MIN,
  PREFIXE_MAX,
  prefixeValide,
  type RegistreAttendu,
} from "../_lib/registres";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

/** Création d'un registre attendu — POST /registres-numerotation. Son code unique empêche un doublon. */
export function CreationRegistre({
  attendu,
  existants,
  onDone,
  onCancel,
}: {
  attendu: RegistreAttendu;
  existants: RegistreNumerotation[];
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [libelle, setLibelle] = useState(attendu.libelle);
  const [prefixe, setPrefixe] = useState("");
  const [chiffres, setChiffres] = useState(CHIFFRES_PAR_DEFAUT);
  const [relecture, setRelecture] = useState(false);
  const id = `registre-${attendu.code}`;

  // Deux registres de même préfixe donneraient deux fois le même numéro.
  const homonyme = existants.find((r) => r.prefixe === prefixe);
  const valide = prefixeValide(prefixe);
  const pret = libelle.trim().length >= LIBELLE_MIN && valide && !homonyme && !submitting;

  async function creer(e: FormEvent) {
    e.preventDefault();
    if (!pret) return;
    if (!relecture) {
      setRelecture(true);
      return;
    }
    const registre = await run<RegistreNumerotation>("/registres-numerotation", "POST", {
      code: attendu.code,
      libelle: libelle.trim(),
      prefixe,
      chiffres,
    });
    if (registre) onDone(`Registre « ${registre.libelle} » créé.`);
    else setRelecture(false);
  }

  return (
    <Formulaire onSubmit={creer} className="mt-3 rounded-xl border border-navy/10 bg-page p-3 md:p-4">
      {relecture ? (
        <p className="text-sm text-navy">
          Premier numéro : <span className="font-medium">{exempleNumero(prefixe, chiffres)}</span>, puis{" "}
          {exempleNumero(prefixe, chiffres, 2)}. La suite repart à 1 chaque 1<sup>er</sup> janvier. Le préfixe et le
          nombre de chiffres ne se modifient plus après la création.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="lg:col-span-2">
            <Field
              label="Libellé"
              htmlFor={`${id}-libelle`}
              hint="Affiché à toute personne qui vérifie un document de ce registre."
              required
            >
              <input
                id={`${id}-libelle`}
                name="libelle"
                required
                minLength={LIBELLE_MIN}
                maxLength={LIBELLE_MAX}
                autoComplete="off"
                value={libelle}
                onChange={(e) => setLibelle(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <Field label="Préfixe" htmlFor={`${id}-prefixe`} hint="Majuscules, chiffres et tirets." required>
            <input
              id={`${id}-prefixe`}
              name="prefixe"
              required
              maxLength={PREFIXE_MAX}
              autoComplete="off"
              value={prefixe}
              onChange={(e) => setPrefixe(e.target.value.toUpperCase())}
              aria-invalid={(!!prefixe && !valide) || !!homonyme}
              aria-describedby={`${id}-apercu`}
              className={INPUT_CLASS}
            />
          </Field>
          <Field label="Chiffres de la suite" htmlFor={`${id}-chiffres`}>
            <select
              id={`${id}-chiffres`}
              name="chiffres"
              value={chiffres}
              onChange={(e) => setChiffres(Number(e.target.value))}
              className={INPUT_CLASS}
            >
              {CHIFFRES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
          <p
            id={`${id}-apercu`}
            aria-live="polite"
            className={`text-sm lg:col-span-2 ${(prefixe && !valide) || homonyme ? "text-status-red" : "text-navy/60"}`}
          >
            {!prefixe
              ? "Le premier numéro s'affichera ici."
              : !valide
                ? "Préfixe refusé : il commence par une majuscule ou un chiffre, sans accent ni espace."
                : homonyme
                  ? `Préfixe déjà pris par « ${homonyme.libelle} » : les numéros des deux registres se confondraient.`
                  : `Premier numéro : ${exempleNumero(prefixe, chiffres)}`}
          </p>
        </div>
      )}
      <Exigence
        pour={`${id}-prefixe`}
        manque={!!prefixe && (!valide || !!homonyme)}
        message={homonyme ? "Choisissez un préfixe qui n'est pas déjà pris." : "Corrigez ce préfixe."}
      />
      {error && <ErrorState message={error} />}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Création…" : relecture ? "Créer le registre" : "Continuer"}
        </button>
        <button
          type="button"
          onClick={() => (relecture ? setRelecture(false) : onCancel())}
          disabled={submitting}
          className={SECONDARY_BUTTON_CLASS}
        >
          {relecture ? "Modifier" : "Revenir"}
        </button>
      </div>
    </Formulaire>
  );
}
