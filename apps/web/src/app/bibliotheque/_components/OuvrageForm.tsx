"use client";

import { useState, type FormEvent } from "react";
import type { CreateOuvrageBody, OuvrageResponseDto, StatutOuvrage } from "@/lib/types/bibliotheque";
import { STATUT_OUVRAGE_LABELS, isUuid, splitList } from "../_lib/labels";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "./ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

const STATUTS = Object.keys(STATUT_OUVRAGE_LABELS) as StatutOuvrage[];

interface OuvrageFormProps {
  /** Ouvrage existant (mode modification) ; absent en création. */
  initial?: OuvrageResponseDto;
  submitLabel: string;
  submitting: boolean;
  /** `statut` n'est fourni qu'en modification (absent de CreateOuvrageDto). */
  onSubmit: (values: CreateOuvrageBody, statut?: StatutOuvrage) => void;
}

/**
 * Formulaire de catalogage d'un ouvrage (création et modification), miroir de
 * CreateOuvrageDto / UpdateOuvrageDto. Contrôles de forme minimaux côté
 * client pour guider la saisie ; le backend reste seul juge (unicité de la
 * cote et de l'ISBN, existence de la section).
 */
export function OuvrageForm({ initial, submitLabel, submitting, onSubmit }: OuvrageFormProps) {
  const [titre, setTitre] = useState(initial?.titre ?? "");
  const [auteur, setAuteur] = useState(initial?.auteur ?? "");
  const [editeur, setEditeur] = useState(initial?.editeur ?? "");
  const [anneeEdition, setAnneeEdition] = useState(initial ? String(initial.anneeEdition) : "");
  const [isbn, setIsbn] = useState(initial?.isbn ?? "");
  const [cote, setCote] = useState(initial?.cote ?? "");
  const [classificationDewey, setClassificationDewey] = useState(initial?.classificationDewey ?? "");
  const [matieres, setMatieres] = useState(initial?.matieres.join(", ") ?? "");
  const [salle, setSalle] = useState(initial?.salle ?? "");
  const [etagere, setEtagere] = useState(initial?.etagere ?? "");
  const [nombreExemplaires, setNombreExemplaires] = useState(initial ? String(initial.nombreExemplaires) : "1");
  const [sectionId, setSectionId] = useState(initial?.sectionId ?? "");
  const [statut, setStatut] = useState<StatutOuvrage>(initial?.statut ?? "DISPONIBLE");
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError("");

    const annee = Number(anneeEdition);
    const exemplaires = Number(nombreExemplaires);
    const matieresList = splitList(matieres);

    if (!Number.isInteger(annee) || annee < 1000) {
      setValidationError("L'année d'édition doit être une année sur 4 chiffres (ex. 2019).");
      return;
    }
    if (!Number.isInteger(exemplaires) || exemplaires < 1) {
      setValidationError("Le nombre d'exemplaires doit être un entier supérieur ou égal à 1.");
      return;
    }
    if (matieresList.length === 0) {
      setValidationError("Indiquez au moins une matière (séparez-les par des virgules).");
      return;
    }
    if (!isUuid(sectionId)) {
      setValidationError("L'identifiant de section doit être un identifiant (UUID) valide.");
      return;
    }

    const values: CreateOuvrageBody = {
      titre: titre.trim(),
      auteur: auteur.trim(),
      editeur: editeur.trim(),
      anneeEdition: annee,
      cote: cote.trim(),
      matieres: matieresList,
      salle: salle.trim(),
      etagere: etagere.trim(),
      nombreExemplaires: exemplaires,
      sectionId: sectionId.trim(),
    };
    if (isbn.trim()) values.isbn = isbn.trim();
    if (classificationDewey.trim()) values.classificationDewey = classificationDewey.trim();
    onSubmit(values, initial ? statut : undefined);
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <legend className="sr-only">Informations de l&rsquo;ouvrage</legend>

        <Field label="Titre" htmlFor="titre" required wide>
          <input id="titre" required value={titre} onChange={(e) => setTitre(e.target.value)} className={INPUT_CLASS} />
        </Field>
        <Field label="Auteur" htmlFor="auteur" required hint="Format conseillé : NOM, Prénom">
          <input id="auteur" required value={auteur} onChange={(e) => setAuteur(e.target.value)} className={INPUT_CLASS} />
        </Field>
        <Field label="Éditeur" htmlFor="editeur" required>
          <input id="editeur" required value={editeur} onChange={(e) => setEditeur(e.target.value)} className={INPUT_CLASS} />
        </Field>
        <Field label="Année d'édition" htmlFor="anneeEdition" required>
          <input
            id="anneeEdition"
            type="number"
            inputMode="numeric"
            required
            min={1000}
            value={anneeEdition}
            onChange={(e) => setAnneeEdition(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="ISBN" htmlFor="isbn" hint="Facultatif — doit être unique s'il est renseigné.">
          <input id="isbn" value={isbn} onChange={(e) => setIsbn(e.target.value)} className={INPUT_CLASS} />
        </Field>
        <Field label="Cote" htmlFor="cote" required hint="Unique. Ex. 370.1-DUR (Dewey + 3 lettres de l'auteur).">
          <input id="cote" required value={cote} onChange={(e) => setCote(e.target.value)} className={INPUT_CLASS} />
        </Field>
        <Field label="Classification Dewey" htmlFor="classificationDewey" hint="Facultatif. Ex. 370.1">
          <input
            id="classificationDewey"
            value={classificationDewey}
            onChange={(e) => setClassificationDewey(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Matières" htmlFor="matieres" required wide hint="Séparez les matières par des virgules.">
          <input
            id="matieres"
            required
            value={matieres}
            onChange={(e) => setMatieres(e.target.value)}
            placeholder="Pédagogie, Didactique"
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Salle" htmlFor="salle" required>
          <input id="salle" required value={salle} onChange={(e) => setSalle(e.target.value)} placeholder="Salle A" className={INPUT_CLASS} />
        </Field>
        <Field label="Étagère" htmlFor="etagere" required>
          <input id="etagere" required value={etagere} onChange={(e) => setEtagere(e.target.value)} placeholder="A3-2" className={INPUT_CLASS} />
        </Field>
        <Field label="Nombre d'exemplaires" htmlFor="nombreExemplaires" required>
          <input
            id="nombreExemplaires"
            type="number"
            inputMode="numeric"
            required
            min={1}
            value={nombreExemplaires}
            onChange={(e) => setNombreExemplaires(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Identifiant de la section"
          htmlFor="sectionId"
          required
          hint={
            initial
              ? `Section actuelle : ${initial.sectionNom}.`
              : "Identifiant technique (UUID) de la section — à demander à l'administrateur tant que la liste des sections n'est pas disponible."
          }
        >
          <input
            id="sectionId"
            required
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            placeholder="xxxxxxxx-xxxx-4xxx-xxxx-xxxxxxxxxxxx"
            className={`${INPUT_CLASS} font-mono`}
          />
        </Field>
        {initial && (
          <Field label="Statut" htmlFor="statutOuvrage">
            <select
              id="statutOuvrage"
              value={statut}
              onChange={(e) => setStatut(e.target.value as StatutOuvrage)}
              className={INPUT_CLASS}
            >
              {STATUTS.map((s) => (
                <option key={s} value={s}>
                  {STATUT_OUVRAGE_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
        )}
      </fieldset>

      {validationError && (
        <p className="mt-4 text-sm text-status-red" role="alert">
          {validationError}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Enregistrement…" : submitLabel}
        </button>
      </div>
    </Formulaire>
  );
}
