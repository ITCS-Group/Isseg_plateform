"use client";

import { useState, type FormEvent } from "react";
import type {
  CreateDocumentAcademiqueBody,
  DocumentAcademiqueResponseDto,
  TypeDocumentAcademique,
  UpdateDocumentAcademiqueBody,
} from "@/lib/types/bibliotheque";
import { TYPE_DOCUMENT_LABELS, isUuid, splitList } from "../_lib/labels";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "./ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

const TYPES = Object.keys(TYPE_DOCUMENT_LABELS) as TypeDocumentAcademique[];

type DocumentFormProps = {
  submitting: boolean;
  submitLabel: string;
} & (
  | { initial?: undefined; onCreate: (body: CreateDocumentAcademiqueBody) => void }
  | { initial: DocumentAcademiqueResponseDto; onUpdate: (body: UpdateDocumentAcademiqueBody) => void }
);

/**
 * Formulaire d'un document académique (thèse / mémoire).
 * - Création : tous les champs de CreateDocumentAcademiqueDto.
 * - Modification : uniquement les champs acceptés par
 *   UpdateDocumentAcademiqueDto (type, titre, résumé, mots-clés, diffusion,
 *   embargo, directeur) — l'auteur, l'année, la filière, le niveau et
 *   l'URL du PDF ne sont pas modifiables via l'API.
 */
export function DocumentForm(props: DocumentFormProps) {
  const { initial, submitting, submitLabel } = props;
  const isEdit = !!initial;

  const [type, setType] = useState<TypeDocumentAcademique>(initial?.type ?? "MEMOIRE_LICENCE");
  const [titre, setTitre] = useState(initial?.titre ?? "");
  const [anneeUniversitaire, setAnneeUniversitaire] = useState("");
  const [filiere, setFiliere] = useState("");
  const [niveau, setNiveau] = useState("");
  const [urlPdf, setUrlPdf] = useState("");
  const [motsCles, setMotsCles] = useState(initial?.motsCles.join(", ") ?? "");
  const [resume, setResume] = useState(initial?.resume ?? "");
  const [diffusionAutorisee, setDiffusionAutorisee] = useState(initial?.diffusionAutorisee ?? false);
  const [embargoJusqua, setEmbargoJusqua] = useState(initial?.embargoJusqua?.slice(0, 10) ?? "");
  const [auteurId, setAuteurId] = useState("");
  const [directeurMemoireId, setDirecteurMemoireId] = useState(initial?.directeurMemoireId ?? "");
  const [validationError, setValidationError] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError("");

    const motsClesList = splitList(motsCles);
    if (motsClesList.length === 0) {
      setValidationError("Indiquez au moins un mot-clé (séparez-les par des virgules).");
      return;
    }
    if (resume.trim().length === 0) {
      setValidationError("Le résumé est obligatoire.");
      return;
    }
    if (directeurMemoireId.trim() && !isUuid(directeurMemoireId)) {
      setValidationError("L'identifiant du directeur de mémoire doit être un identifiant (UUID) valide.");
      return;
    }

    const common = {
      type,
      titre: titre.trim(),
      resume: resume.trim(),
      motsCles: motsClesList,
      diffusionAutorisee,
      ...(embargoJusqua ? { embargoJusqua } : {}),
      ...(directeurMemoireId.trim() ? { directeurMemoireId: directeurMemoireId.trim() } : {}),
    };

    if (props.initial) {
      props.onUpdate(common);
      return;
    }

    if (!isUuid(auteurId)) {
      setValidationError("L'identifiant de l'étudiant auteur doit être un identifiant (UUID) valide.");
      return;
    }
    props.onCreate({
      ...common,
      anneeUniversitaire: anneeUniversitaire.trim(),
      filiere: filiere.trim(),
      niveau: niveau.trim(),
      urlPdf: urlPdf.trim(),
      auteurId: auteurId.trim(),
    });
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <legend className="sr-only">Informations du document</legend>

        <Field label="Titre" htmlFor="titre" required wide>
          <input id="titre" required value={titre} onChange={(e) => setTitre(e.target.value)} className={INPUT_CLASS} />
        </Field>
        <Field label="Type de document" htmlFor="type" required>
          <select
            id="type"
            value={type}
            onChange={(e) => setType(e.target.value as TypeDocumentAcademique)}
            className={INPUT_CLASS}
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_DOCUMENT_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>

        {!isEdit && (
          <>
            <Field label="Année universitaire" htmlFor="anneeUniversitaire" required hint="Ex. 2025-2026">
              <input
                id="anneeUniversitaire"
                required
                value={anneeUniversitaire}
                onChange={(e) => setAnneeUniversitaire(e.target.value)}
                placeholder="2025-2026"
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Filière" htmlFor="filiere" required>
              <input
                id="filiere"
                required
                value={filiere}
                onChange={(e) => setFiliere(e.target.value)}
                placeholder="Sciences de l'Éducation"
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Niveau" htmlFor="niveau" required hint="Ex. L3, M2">
              <input id="niveau" required value={niveau} onChange={(e) => setNiveau(e.target.value)} className={INPUT_CLASS} />
            </Field>
            <Field
              label="Adresse du fichier PDF"
              htmlFor="urlPdf"
              required
              wide
              hint="Lien vers le PDF déposé sur l'espace de stockage de l'ISSEG (le téléversement direct n'est pas encore disponible)."
            >
              <input
                id="urlPdf"
                type="url"
                required
                value={urlPdf}
                onChange={(e) => setUrlPdf(e.target.value)}
                placeholder="https://…"
                className={INPUT_CLASS}
              />
            </Field>
            <Field
              label="Identifiant de l'étudiant auteur"
              htmlFor="auteurId"
              required
              hint="Identifiant technique (UUID) de la fiche étudiant — à demander à la Scolarité."
            >
              <input
                id="auteurId"
                required
                value={auteurId}
                onChange={(e) => setAuteurId(e.target.value)}
                placeholder="xxxxxxxx-xxxx-4xxx-xxxx-xxxxxxxxxxxx"
                className={`${INPUT_CLASS} font-mono`}
              />
            </Field>
          </>
        )}

        <Field
          label="Identifiant du directeur de mémoire"
          htmlFor="directeurMemoireId"
          hint="Facultatif — identifiant technique (UUID) de la fiche enseignant."
        >
          <input
            id="directeurMemoireId"
            value={directeurMemoireId}
            onChange={(e) => setDirecteurMemoireId(e.target.value)}
            placeholder="xxxxxxxx-xxxx-4xxx-xxxx-xxxxxxxxxxxx"
            className={`${INPUT_CLASS} font-mono`}
          />
        </Field>
        <Field label="Mots-clés" htmlFor="motsCles" required wide hint="Séparez les mots-clés par des virgules.">
          <input
            id="motsCles"
            required
            value={motsCles}
            onChange={(e) => setMotsCles(e.target.value)}
            placeholder="apprentissage, projet, primaire"
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Résumé" htmlFor="resume" required wide>
          <textarea
            id="resume"
            required
            rows={5}
            value={resume}
            onChange={(e) => setResume(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Embargo jusqu'au"
          htmlFor="embargoJusqua"
          hint={
            isEdit
              ? "Facultatif. Une date déjà enregistrée ne peut pas être effacée depuis cet écran."
              : "Facultatif — le document reste invisible des lecteurs jusqu'à cette date."
          }
        >
          <input
            id="embargoJusqua"
            type="date"
            value={embargoJusqua}
            onChange={(e) => setEmbargoJusqua(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <div className="flex min-w-0 items-start gap-3 md:pt-7">
          <input
            id="diffusionAutorisee"
            type="checkbox"
            checked={diffusionAutorisee}
            onChange={(e) => setDiffusionAutorisee(e.target.checked)}
            className="mt-0.5 h-4 w-4 flex-shrink-0 rounded border-navy/30"
          />
          <label htmlFor="diffusionAutorisee" className="text-sm text-navy">
            Diffusion autorisée par l&rsquo;auteur
            <span className="block text-xs text-navy/50">
              Sans cet accord, le document n&rsquo;est pas visible des étudiants ni des enseignants.
            </span>
          </label>
        </div>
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
