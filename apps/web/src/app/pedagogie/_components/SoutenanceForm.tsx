"use client";

import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import type { MemoireSuiviDetail, QualiteJury } from "@/lib/types/memoires";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { QUALITE_JURY_LABELS } from "@/app/etudiant/_lib/memoire";
import { JURY_MAX, JURY_MIN, LIEU_MAX, MEMBRE_EXTERIEUR_MAX } from "../_lib/memoires";
import { ChoixPersonnel, type PersonneChoisie } from "./ChoixPersonnel";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

/** Corps de POST /memoires/:id/soutenance, sans la version. */
export interface Soutenance {
  dateSoutenance: string;
  lieu: string;
  jury: { qualite: QualiteJury; personnelId?: string; nomExterne?: string }[];
}

interface Membre {
  cle: number;
  qualite: QualiteJury;
  externe: boolean;
  personne: PersonneChoisie | null;
  nomExterne: string;
}

const QUALITES = Object.keys(QUALITE_JURY_LABELS) as QualiteJury[];

/** Jury de la dernière séance s'il y en a eu une, sinon un président, l'encadrant et un examinateur. */
function juryInitial(m: MemoireSuiviDetail): Membre[] {
  const vide = { externe: false, personne: null, nomExterne: "" };
  if (m.jury.length === 0) {
    return [
      { ...vide, cle: 0, qualite: "PRESIDENT" },
      { ...vide, cle: 1, qualite: "ENCADRANT", personne: m.encadrant },
      { ...vide, cle: 2, qualite: "EXAMINATEUR" },
    ];
  }
  return m.jury.map((j, cle) => {
    if (j.externe) return { ...vide, cle, qualite: j.qualite, externe: true, nomExterne: j.nom };
    // L'encadrant a pu changer depuis la dernière séance : seul celui du mémoire est admis.
    if (j.qualite === "ENCADRANT") return { ...vide, cle, qualite: j.qualite, personne: m.encadrant };
    const personne = j.personnelId ? { id: j.personnelId, prenom: "", nom: j.nom } : null;
    return { ...vide, cle, qualite: j.qualite, personne };
  });
}

/** Valeur d'un `<input type="datetime-local">`, à l'heure du poste. */
function versChampDate(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const estComplet = (m: Membre) => (m.externe ? m.nomExterne.trim() !== "" : m.personne !== null);

/** Date, lieu et jury d'une soutenance, à fixer ou à refixer. */
export function SoutenanceForm({
  memoire: m,
  pending,
  onSubmit,
  onCancel,
}: {
  memoire: MemoireSuiviDetail;
  pending: boolean;
  onSubmit: (soutenance: Soutenance) => void;
  onCancel: () => void;
}) {
  const refixe = m.statut === "PROGRAMME";
  const [date, setDate] = useState(refixe && m.dateSoutenance ? versChampDate(m.dateSoutenance) : "");
  const [lieu, setLieu] = useState(refixe ? (m.lieuSoutenance ?? "") : "");
  const [jury, setJury] = useState(() => juryInitial(m));

  const unPresident = jury.filter((j) => j.qualite === "PRESIDENT").length === 1;
  const pret = date !== "" && lieu.trim() !== "" && unPresident && jury.every(estComplet) && !pending;
  const passee = date !== "" && new Date(date) < new Date();

  const modifier = (cle: number, champs: Partial<Membre>) =>
    setJury((js) => js.map((j) => (j.cle === cle ? { ...j, ...champs } : j)));

  const ajouter = () =>
    setJury((js) => [
      ...js,
      {
        cle: Math.max(...js.map((j) => j.cle)) + 1,
        qualite: "EXAMINATEUR",
        externe: false,
        personne: null,
        nomExterne: "",
      },
    ]);

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (!pret) return;
    onSubmit({
      dateSoutenance: new Date(date).toISOString(),
      lieu: lieu.trim(),
      jury: jury.map((j) => ({
        qualite: j.qualite,
        ...(j.externe ? { nomExterne: j.nomExterne.trim() } : { personnelId: j.personne?.id }),
      })),
    });
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 space-y-4 rounded-xl border border-navy/10 bg-page p-3">
      <p className="text-sm text-navy">
        {refixe
          ? "La nouvelle séance remplace la précédente. L'étudiant, l'encadrant et le nouveau jury seront prévenus."
          : "L'étudiant, l'encadrant et les membres du jury qui ont un compte seront prévenus."}
      </p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Field
          label="Date et heure"
          htmlFor="date-soutenance"
          hint={passee ? "Cette date est passée : vous enregistrez une soutenance déjà tenue." : undefined}
          required
        >
          <input
            id="date-soutenance"
            type="datetime-local"
            required
            min="2000-01-01T00:00"
            max="2099-12-31T23:59"
            value={date}
            disabled={pending}
            onChange={(e) => setDate(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Lieu" htmlFor="lieu-soutenance" required>
          <input
            id="lieu-soutenance"
            type="text"
            required
            maxLength={LIEU_MAX}
            value={lieu}
            disabled={pending}
            onChange={(e) => setLieu(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-navy">Jury</h3>
        <p className="mt-1 text-xs text-navy/60">{JURY_MIN} membres au moins, dont un président et un seul.</p>
        <ul className="mt-2 space-y-3">
          {jury.map((j, i) => (
            <li key={j.cle} className="rounded-lg border border-navy/10 bg-white p-3">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-[12rem_minmax(0,1fr)]">
                <Field label={`Membre ${i + 1}`} htmlFor={`qualite-${j.cle}`}>
                  <select
                    id={`qualite-${j.cle}`}
                    value={j.qualite}
                    disabled={pending}
                    onChange={(e) => modifier(j.cle, { qualite: e.target.value as QualiteJury })}
                    className={INPUT_CLASS}
                  >
                    {QUALITES.map((q) => (
                      <option key={q} value={q}>
                        {QUALITE_JURY_LABELS[q]}
                      </option>
                    ))}
                  </select>
                </Field>
                {j.externe ? (
                  <Field label="Nom et organisme" htmlFor={`externe-${j.cle}`} required>
                    <input
                      id={`externe-${j.cle}`}
                      type="text"
                      required
                      maxLength={MEMBRE_EXTERIEUR_MAX}
                      value={j.nomExterne}
                      disabled={pending}
                      onChange={(e) => modifier(j.cle, { nomExterne: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </Field>
                ) : (
                  <ChoixPersonnel
                    id={`personne-${j.cle}`}
                    label="Personne"
                    value={j.personne}
                    onChange={(personne) => modifier(j.cle, { personne })}
                    disabled={pending}
                    required
                  />
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-sm text-navy">
                  <input
                    type="checkbox"
                    checked={j.externe}
                    disabled={pending}
                    onChange={(e) => modifier(j.cle, { externe: e.target.checked })}
                    className="h-4 w-4 accent-navy"
                  />
                  Extérieur à l&rsquo;ISSEG
                </label>
                {jury.length > JURY_MIN && (
                  <button
                    type="button"
                    onClick={() => setJury((js) => js.filter((x) => x.cle !== j.cle))}
                    disabled={pending}
                    aria-label={`Retirer le membre ${i + 1}`}
                    className="text-sm font-medium text-status-red underline underline-offset-2 disabled:opacity-40"
                  >
                    Retirer
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <Exigence pour="jury" manque={!unPresident} message="Le jury compte un président, et un seul." />
        {!unPresident && (
          <p role="status" className="mt-2 text-sm text-status-red">
            Désignez un président, et un seul.
          </p>
        )}
        {jury.length < JURY_MAX && (
          <button
            type="button"
            onClick={ajouter}
            disabled={pending}
            className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
          >
            <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
            Ajouter un membre
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Envoi…" : refixe ? "Confirmer la nouvelle séance" : "Confirmer la soutenance"}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          Revenir
        </button>
      </div>
    </Formulaire>
  );
}
