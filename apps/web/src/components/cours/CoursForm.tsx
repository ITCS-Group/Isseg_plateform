"use client";

import { useState, type FormEvent } from "react";
import type { ContenuCours, DetailCours } from "@/lib/types/cours";
import { EntityPicker, type PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { CODE_MAX, TEXTE_MAX, TITRE_MAX } from "./cours";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

/** Ligne de GET /personnels?enseignant=true, réduite à ce que le choix affiche. */
interface Titulaire {
  nom: string;
  prenom: string;
  matricule: string;
  enseignant: { id: string };
}

interface CoursFormProps {
  /** Cours existant ; absent en création. */
  initial?: DetailCours;
  /** L'enseignant saisit ses propres cours : le titulaire, c'est lui. */
  choixTitulaire: boolean;
  submitLabel: string;
  submitting: boolean;
  apiError?: string;
  onSubmit: (contenu: ContenuCours) => void;
  onCancel: () => void;
}

/** Contenu d'un cours, soumis à la validation de la DGA Études. */
export function CoursForm({
  initial,
  choixTitulaire,
  submitLabel,
  submitting,
  apiError,
  onSubmit,
  onCancel,
}: CoursFormProps) {
  const [codeCours, setCodeCours] = useState(initial?.codeCours ?? "");
  const [titre, setTitre] = useState(initial?.titre ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [objectifsPedagogiques, setObjectifs] = useState(initial?.objectifsPedagogiques ?? "");
  const [titulaire, setTitulaire] = useState<PickerOption | null>(
    initial
      ? { id: initial.enseignant.id, primary: `${initial.enseignant.prenom} ${initial.enseignant.nom}` }
      : null,
  );
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const contenu = {
      codeCours: codeCours.trim(),
      titre: titre.trim(),
      description: description.trim(),
      objectifsPedagogiques: objectifsPedagogiques.trim(),
    };
    if (Object.values(contenu).some((v) => !v)) return setValidationError("Tous les champs sont obligatoires.");
    if (choixTitulaire && !titulaire) return setValidationError("Choisissez l'enseignant titulaire du cours.");
    setValidationError("");
    onSubmit({ ...contenu, ...(choixTitulaire && titulaire && { enseignantId: titulaire.id }) });
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 lg:grid-cols-[16rem_1fr]">
        <legend className="sr-only">Cours</legend>
        <Exigence pour="titulaire" manque={choixTitulaire && !titulaire} message="Choisissez l'enseignant titulaire du cours." />
        <Field label="Code" htmlFor="code" required hint="Lettres, chiffres, « - » ou « _ ». Unique.">
          <input
            id="code"
            required
            maxLength={CODE_MAX}
            pattern="[A-Z0-9][A-Z0-9_\-]*"
            title="Lettres, chiffres, « - » ou « _ », en commençant par une lettre ou un chiffre"
            autoComplete="off"
            value={codeCours}
            onChange={(e) => setCodeCours(e.target.value.toUpperCase())}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Intitulé" htmlFor="titre" required hint="Tel qu'il figurera sur les notes et les relevés.">
          <input
            id="titre"
            required
            maxLength={TITRE_MAX}
            value={titre}
            onChange={(e) => setTitre(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        {choixTitulaire && (
          <div className="min-w-0 lg:col-span-2">
            <Field
              label="Enseignant titulaire"
              htmlFor="titulaire"
              required
              hint="S'il manque, les ressources humaines doivent d'abord l'enregistrer comme enseignant."
            >
              <EntityPicker<Titulaire>
                id="titulaire"
                path="/personnels"
                filtres={{ enseignant: "true", actif: "true" }}
                value={titulaire}
                onChange={setTitulaire}
                toOption={(p) => ({ id: p.enseignant.id, primary: `${p.prenom} ${p.nom}`, secondary: p.matricule })}
                emptyLabel="Aucun enseignant choisi"
                searchLabel="Rechercher un enseignant par nom ou par matricule"
                searchPlaceholder="Nom ou matricule…"
                itemLabel="enseignant(s)"
                noItemsLabel="Aucun enseignant en activité."
                disabled={submitting}
              />
            </Field>
          </div>
        )}
        <div className="min-w-0 lg:col-span-2">
          <Field label="Description" htmlFor="description" required>
            <textarea
              id="description"
              required
              rows={5}
              maxLength={TEXTE_MAX}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        <div className="min-w-0 lg:col-span-2">
          <Field label="Objectifs pédagogiques" htmlFor="objectifs" required>
            <textarea
              id="objectifs"
              required
              rows={5}
              maxLength={TEXTE_MAX}
              value={objectifsPedagogiques}
              onChange={(e) => setObjectifs(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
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
