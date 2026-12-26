"use client";

import { useState, type FormEvent } from "react";
import { EntityPicker, type PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { toDateInputValue } from "@/app/admin/referentiels/_lib/referentiels";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import type { CompteDisponible, ContenuFiche, FichePersonnel, StatutEmploi } from "@/lib/types/personnel";
import { STATUTS_EMPLOI } from "../_lib/personnel";
import { ChoixDepartement } from "./ChoixDepartement";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

interface FicheFormProps {
  /** Fiche existante ; absente en création, où le compte se choisit. */
  initial?: FichePersonnel;
  submitLabel: string;
  submitting: boolean;
  apiError?: string;
  onSubmit: (contenu: ContenuFiche, utilisateurId: string) => void;
  onCancel: () => void;
}

/** Formulaire d'une fiche du personnel. Le nom vient du compte, qui ne change plus ensuite. */
export function FicheForm({ initial, submitLabel, submitting, apiError, onSubmit, onCancel }: FicheFormProps) {
  const [compte, setCompte] = useState<PickerOption | null>(null);
  const [matricule, setMatricule] = useState(initial?.matricule ?? "");
  const [poste, setPoste] = useState(initial?.poste ?? "");
  const [statutEmploi, setStatutEmploi] = useState<StatutEmploi | "">(initial?.statutEmploi ?? "");
  const [dateEmbauche, setDateEmbauche] = useState(toDateInputValue(initial?.dateEmbauche));
  const [departementId, setDepartementId] = useState(initial?.departement?.id ?? "");
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!initial && !compte) return setValidationError("Choisissez le compte de la personne.");
    if (!poste.trim() || !statutEmploi) return setValidationError("Le poste et le statut sont obligatoires.");
    setValidationError("");
    onSubmit(
      {
        matricule: matricule.trim(),
        poste: poste.trim(),
        statutEmploi,
        dateEmbauche,
        departementId: departementId || null,
      },
      compte?.id ?? "",
    );
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <legend className="sr-only">Fiche du personnel</legend>
        <Exigence pour="compte" manque={!initial && !compte} message="Choisissez le compte de la personne." />
        {!initial && (
          <div className="min-w-0 lg:col-span-2">
            <Field
              label="Compte de la personne"
              htmlFor="compte"
              required
              hint="Comptes actifs sans fiche. S'il manque, demandez à l'administrateur de le créer."
            >
              <EntityPicker<CompteDisponible>
                id="compte"
                path="/personnels/comptes-disponibles"
                value={compte}
                onChange={setCompte}
                toOption={(c) => ({ id: c.id, primary: `${c.prenom} ${c.nom}`, secondary: c.email })}
                emptyLabel="Aucun compte choisi"
                searchLabel="Rechercher un compte par nom ou par e-mail"
                searchPlaceholder="Nom ou e-mail…"
                itemLabel="compte(s)"
                noItemsLabel="Tous les comptes ont déjà une fiche."
                disabled={submitting}
              />
            </Field>
          </div>
        )}
        <Field label="Matricule" htmlFor="matricule" required hint="Lettres, chiffres, « - », « _ », « . » ou « / ».">
          <input
            id="matricule"
            required
            maxLength={30}
            pattern="[A-Za-z0-9][A-Za-z0-9_.\/\-]*"
            title="Lettres, chiffres, « - », « _ », « . » ou « / »"
            autoComplete="off"
            value={matricule}
            onChange={(e) => setMatricule(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Poste" htmlFor="poste" required>
          <input
            id="poste"
            required
            maxLength={150}
            value={poste}
            onChange={(e) => setPoste(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Statut" htmlFor="statut" required>
          <select
            id="statut"
            required
            value={statutEmploi}
            onChange={(e) => setStatutEmploi(e.target.value as StatutEmploi)}
            className={INPUT_CLASS}
          >
            <option value="" disabled>
              Choisir…
            </option>
            {Object.entries(STATUTS_EMPLOI).map(([valeur, libelle]) => (
              <option key={valeur} value={valeur}>
                {libelle}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Date d'embauche" htmlFor="embauche" required>
          <input
            id="embauche"
            type="date"
            required
            min="1950-01-01"
            max="2100-12-31"
            value={dateEmbauche}
            onChange={(e) => setDateEmbauche(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <div className="min-w-0 lg:col-span-2">
          <ChoixDepartement
            id="departement"
            value={departementId}
            onChange={setDepartementId}
            vide="Sans département"
            actuel={initial?.departement}
          />
        </div>
      </fieldset>
      <FormFooter
        validationError={validationError}
        apiError={apiError}
        submitting={submitting}
        submitLabel={submitLabel}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
