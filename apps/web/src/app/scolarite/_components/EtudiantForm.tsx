"use client";

import { useState, type FormEvent } from "react";
import type { CreateEtudiantBody, EtudiantListItem } from "@/lib/types/inscriptions";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { aujourdhui } from "../_lib/inscriptions";
import { Formulaire } from "@/components/formulaire/Formulaire";

/**
 * Création d'un étudiant — POST /etudiants. Le matricule n'est pas saisi : il
 * est attribué à la validation du premier dossier. Le compte créé est inactif.
 */
export function EtudiantForm({
  onCreated,
  onCancel,
}: {
  onCreated: (etudiant: EtudiantListItem) => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [valeurs, setValeurs] = useState({
    nom: "",
    prenom: "",
    email: "",
    dateNaissance: "",
    telephone: "",
    ine: "",
  });

  function champ(cle: keyof typeof valeurs) {
    return {
      id: `etudiant-${cle}`,
      value: valeurs[cle],
      onChange: (e: { target: { value: string } }) => setValeurs((v) => ({ ...v, [cle]: e.target.value })),
      className: INPUT_CLASS,
    };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const { telephone, ine, ...obligatoires } = valeurs;
    const body: CreateEtudiantBody = { ...obligatoires };
    if (telephone.trim()) body.telephone = telephone;
    if (ine.trim()) body.ine = ine;
    const cree = await run<EtudiantListItem>("/etudiants", "POST", body);
    if (cree) onCreated(cree);
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-xl border border-navy/10 bg-page p-4">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold text-navy">Nouvel étudiant</legend>
        <Field label="Nom" htmlFor="etudiant-nom" required>
          <input required maxLength={100} autoComplete="off" {...champ("nom")} />
        </Field>
        <Field label="Prénom" htmlFor="etudiant-prenom" required>
          <input required maxLength={100} autoComplete="off" {...champ("prenom")} />
        </Field>
        <Field label="Date de naissance" htmlFor="etudiant-dateNaissance" required>
          <input required type="date" max={aujourdhui()} {...champ("dateNaissance")} />
        </Field>
        <Field label="Adresse e-mail" htmlFor="etudiant-email" required hint="Une adresse propre à l'étudiant.">
          <input required type="email" maxLength={254} autoComplete="off" {...champ("email")} />
        </Field>
        <Field label="INE" htmlFor="etudiant-ine" hint="Identifiant figurant sur le dossier Parcoursup.">
          <input maxLength={32} autoComplete="off" {...champ("ine")} />
        </Field>
        <Field label="Téléphone" htmlFor="etudiant-telephone">
          <input type="tel" maxLength={30} autoComplete="off" {...champ("telephone")} />
        </Field>
      </fieldset>
      {error && <ErrorState message={error} />}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Création…" : "Créer l'étudiant"}
        </button>
      </div>
    </Formulaire>
  );
}
