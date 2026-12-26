"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { aujourdhui } from "@/app/scolarite/_lib/inscriptions";
import type { SensAvis } from "@/lib/types/publications";
import {
  AVIS_MAX,
  CODE_ARCHIVE_PATTERN,
  EXEMPLAIRES_MAX,
  isbnValide,
  MOTIF_DECISION_MAX,
  MOTIF_ISBN_MAX,
  NOM_MAX,
  SENS_AVIS,
} from "../_lib/publications";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Le refus de l'API s'affiche sous le formulaire, dont la saisie reste en place. */
interface EtapeFormProps {
  submitting: boolean;
  onSubmit: (corps: object) => void;
  onCancel: () => void;
}

function Cadre({
  submitting,
  submitLabel,
  manque,
  onSubmit,
  onCancel,
  children,
}: {
  submitting: boolean;
  submitLabel: string;
  manque?: string;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (!submitting) onSubmit();
  }
  return (
    <Formulaire onSubmit={envoyer} className="mt-4 rounded-xl border border-navy/10 bg-page p-3">
      <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
        {children}
      </fieldset>
      {manque && (
        <p className="mt-3 text-sm text-status-red" role="alert">
          {manque}
        </p>
      )}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Envoi…" : submitLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
          Revenir
        </button>
      </div>
    </Formulaire>
  );
}

function ChampDate({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label} htmlFor={id} required>
      <input
        id={id}
        type="date"
        required
        max={aujourdhui()}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={INPUT_CLASS}
      />
    </Field>
  );
}

/** Avis d'un membre du comité, saisi en son nom : un seul par lecteur et par tour. */
export function AvisForm({ submitting, onSubmit, onCancel }: EtapeFormProps) {
  const [lecteur, setLecteur] = useState("");
  const [sens, setSens] = useState("");
  const [commentaire, setCommentaire] = useState("");
  const nom = lecteur.trim();
  return (
    <Cadre
      submitting={submitting}
      submitLabel="Enregistrer l'avis"
      onSubmit={() =>
        nom && onSubmit({ lecteur: nom, sens, ...(commentaire.trim() ? { commentaire: commentaire.trim() } : {}) })
      }
      onCancel={onCancel}
    >
      <Field label="Membre du comité" htmlFor="lecteur" required>
        <input
          id="lecteur"
          required
          minLength={2}
          maxLength={NOM_MAX}
          autoComplete="off"
          value={lecteur}
          onChange={(e) => setLecteur(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
      <Field label="Avis" htmlFor="sens" required>
        <select id="sens" required value={sens} onChange={(e) => setSens(e.target.value)} className={INPUT_CLASS}>
          <option value="" disabled>
            Choisir…
          </option>
          {(Object.keys(SENS_AVIS) as SensAvis[]).map((s) => (
            <option key={s} value={s}>
              {SENS_AVIS[s].label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Commentaire" htmlFor="commentaire" hint="Facultatif. Un avis enregistré ne se modifie plus." wide>
        <textarea
          id="commentaire"
          rows={4}
          maxLength={AVIS_MAX}
          value={commentaire}
          onChange={(e) => setCommentaire(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
    </Cadre>
  );
}

const DECISIONS = {
  ACCEPTEE: { label: "Accepter", effet: "La publication pourra paraître." },
  A_REVISER: { label: "Demander une révision", effet: "Un nouveau manuscrit et de nouveaux avis seront nécessaires." },
  REJETEE: { label: "Rejeter", effet: "Le dossier sera clos définitivement." },
};
type Decision = keyof typeof DECISIONS;

/** Décision du comité de lecture. */
export function DecisionForm({ submitting, onSubmit, onCancel }: EtapeFormProps) {
  const [decision, setDecision] = useState<Decision | "">("");
  const [date, setDate] = useState("");
  const [motif, setMotif] = useState("");
  const [manque, setManque] = useState("");
  const motive = decision !== "" && decision !== "ACCEPTEE";

  function envoyer() {
    const texte = motif.trim();
    const probleme = motive && !texte ? "Indiquez le motif." : "";
    setManque(probleme);
    if (!probleme) onSubmit({ decision, dateDecision: date, ...(texte ? { motif: texte } : {}) });
  }

  return (
    <Cadre
      submitting={submitting}
      submitLabel="Enregistrer la décision"
      manque={manque}
      onSubmit={envoyer}
      onCancel={onCancel}
    >
      <Field
        label="Décision du comité"
        htmlFor="decision"
        hint={decision ? `${DECISIONS[decision].effet} Une décision ne se reprend pas.` : undefined}
        required
      >
        <select
          id="decision"
          required
          value={decision}
          onChange={(e) => setDecision(e.target.value as Decision)}
          className={INPUT_CLASS}
        >
          <option value="" disabled>
            Choisir…
          </option>
          {(Object.keys(DECISIONS) as Decision[]).map((d) => (
            <option key={d} value={d}>
              {DECISIONS[d].label}
            </option>
          ))}
        </select>
      </Field>
      <ChampDate id="date-decision" label="Date de la réunion" value={date} onChange={setDate} />
      <Field label="Motif" htmlFor="motif-decision" hint={motive ? undefined : "Facultatif pour une acceptation."} required={motive} wide>
        <textarea
          id="motif-decision"
          required={motive}
          rows={4}
          maxLength={MOTIF_DECISION_MAX}
          value={motif}
          onChange={(e) => {
            setMotif(e.target.value);
            setManque("");
          }}
          className={INPUT_CLASS}
        />
      </Field>
    </Cadre>
  );
}

/** ISBN attribué par le service, ou son remplacement motivé avant la parution. */
export function IsbnForm({ actuel, submitting, onSubmit, onCancel }: EtapeFormProps & { actuel: string | null }) {
  const [isbn, setIsbn] = useState("");
  const [motif, setMotif] = useState("");
  const [manque, setManque] = useState("");

  function envoyer() {
    const probleme = !isbnValide(isbn)
      ? "Cet ISBN n'est pas valide : il compte 13 chiffres et commence par 978 ou 979. Vérifiez les chiffres."
      : actuel && !motif.trim()
        ? "Indiquez le motif du remplacement."
        : "";
    setManque(probleme);
    if (!probleme) onSubmit({ isbn: isbn.trim(), ...(actuel ? { motif: motif.trim() } : {}) });
  }

  return (
    <Cadre submitting={submitting} submitLabel="Enregistrer l'ISBN" manque={manque} onSubmit={envoyer} onCancel={onCancel}>
      <Field label={actuel ? "Nouvel ISBN" : "ISBN"} htmlFor="isbn" hint="13 chiffres, avec ou sans tirets." required wide>
        <input
          id="isbn"
          required
          maxLength={30}
          inputMode="numeric"
          autoComplete="off"
          value={isbn}
          onChange={(e) => setIsbn(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
      {actuel && (
        <Field label="Motif du remplacement" htmlFor="motif-isbn" required wide>
          <textarea
            id="motif-isbn"
            required
            rows={2}
            maxLength={MOTIF_ISBN_MAX}
            value={motif}
            onChange={(e) => setMotif(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      )}
    </Cadre>
  );
}

/** Parution et archivage : la notice est figée ensuite. */
export function ParutionForm({ submitting, onSubmit, onCancel }: EtapeFormProps) {
  const [date, setDate] = useState("");
  const [code, setCode] = useState("");
  return (
    <Cadre
      submitting={submitting}
      submitLabel="Confirmer la parution"
      onSubmit={() => onSubmit({ datePublication: date, ...(code.trim() ? { codeArchive: code.trim() } : {}) })}
      onCancel={onCancel}
    >
      <p className="col-span-full text-sm text-navy/70">
        La notice paraîtra au catalogue. Elle ne pourra plus être modifiée ni retirée.
      </p>
      <ChampDate id="date-parution" label="Date de parution" value={date} onChange={setDate} />
      <Field label="Code d'archive" htmlFor="code-archive" hint="Laissez vide pour un numéro automatique.">
        <input
          id="code-archive"
          maxLength={50}
          pattern={CODE_ARCHIVE_PATTERN}
          title="Lettres sans accent, chiffres, espace, « . », « / », « _ » ou « - »"
          autoComplete="off"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
    </Cadre>
  );
}

/** Remise de la copie à la Bibliothèque, constatée une seule fois. */
export function DepotForm({ submitting, onSubmit, onCancel }: EtapeFormProps) {
  const [date, setDate] = useState("");
  const [exemplaires, setExemplaires] = useState("1");
  return (
    <Cadre
      submitting={submitting}
      submitLabel="Enregistrer la remise"
      onSubmit={() => onSubmit({ dateDepot: date, exemplaires: Number(exemplaires) })}
      onCancel={onCancel}
    >
      <ChampDate id="date-depot" label="Date de la remise" value={date} onChange={setDate} />
      <Field label="Nombre d'exemplaires" htmlFor="exemplaires" hint="La remise s'enregistre une seule fois." required>
        <input
          id="exemplaires"
          type="number"
          required
          min={1}
          max={EXEMPLAIRES_MAX}
          step={1}
          value={exemplaires}
          onChange={(e) => setExemplaires(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
    </Cadre>
  );
}
