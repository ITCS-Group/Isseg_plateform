"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import type {
  ModeArrondi,
  NoteManquante,
  RegleRattrapage,
  ReglesCalcul,
  ReglesCalculBody,
} from "@/lib/types/regles-calcul";
import {
  ARRONDIS,
  MENTION_LIBELLE_MAX,
  MENTIONS_MAX,
  nombre,
  NOTES_MANQUANTES,
  RATTRAPAGES,
  VALEUR_MAX,
} from "../_lib/regles-calcul";
import { Formulaire } from "@/components/formulaire/Formulaire";

const POIDS = [
  ["poidsCC", "Contrôles continus"],
  ["poidsTP", "Travaux pratiques"],
  ["poidsExamen", "Examens"],
] as const;

/** Tout est vide au départ : aucune règle de l'ISSEG n'est présumée. */
const texte = (n: number | undefined) => (n === undefined ? "" : String(n));

function Choix<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: T | "";
  options: Record<T, string>;
  onChange: (v: T) => void;
}) {
  return (
    <Field label={label} htmlFor={id} required>
      <select id={id} required value={value} onChange={(e) => onChange(e.target.value as T)} className={INPUT_CLASS}>
        <option value="" disabled>
          Choisir…
        </option>
        {(Object.entries(options) as [T, string][]).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  );
}

function Groupe({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 border-t border-navy/10 pt-4 first:border-0 first:pt-0">
      <legend className="sr-only">{titre}</legend>
      <p aria-hidden="true" className="text-base font-semibold text-navy">
        {titre}
      </p>
      {children}
    </fieldset>
  );
}

/** Saisie des règles de calcul ; `onSubmit` reçoit des valeurs déjà contrôlées. */
export function ReglesForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial: Partial<ReglesCalcul>;
  onSubmit: (regles: ReglesCalculBody) => void;
  onCancel: () => void;
}) {
  const [nombres, setNombres] = useState({
    poidsCC: texte(initial.poidsCC),
    poidsTP: texte(initial.poidsTP),
    poidsExamen: texte(initial.poidsExamen),
    seuil: texte(initial.seuilValidationCours),
    decimales: texte(initial.decimalesArrondi),
  });
  const [arrondi, setArrondi] = useState<ModeArrondi | "">(initial.modeArrondi ?? "");
  const [rattrapage, setRattrapage] = useState<RegleRattrapage | "">(initial.regleRattrapage ?? "");
  const [manquante, setManquante] = useState<NoteManquante | "">(initial.noteManquante ?? "");
  const [mentions, setMentions] = useState(
    (initial.mentions ?? []).map((m) => ({ libelle: m.libelle, seuil: String(m.seuil) })),
  );
  const [erreur, setErreur] = useState("");

  const saisir = (cle: keyof typeof nombres) => (e: { target: { value: string } }) =>
    setNombres({ ...nombres, [cle]: e.target.value });
  const total = POIDS.reduce((s, [cle]) => s + Number(nombres[cle]), 0);

  function changerMention(i: number, champ: Partial<(typeof mentions)[number]>) {
    setMentions(mentions.map((m, j) => (j === i ? { ...m, ...champ } : m)));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const liste = mentions
      .map((m) => ({ libelle: m.libelle.trim(), seuil: Number(m.seuil) }))
      .sort((a, b) => a.seuil - b.seuil);
    const uniques = (valeurs: unknown[]) => new Set(valeurs).size === valeurs.length;
    if (total <= 0) return setErreur("Au moins un type d'épreuve doit compter.");
    if (liste.some((m) => !m.libelle)) return setErreur("Chaque mention doit avoir un nom.");
    if (!uniques(liste.map((m) => m.libelle.toLocaleLowerCase("fr")))) return setErreur("Deux mentions portent le même nom.");
    if (!uniques(liste.map((m) => m.seuil))) return setErreur("Deux mentions ont la même moyenne minimale.");
    if (!arrondi || !rattrapage || !manquante) return setErreur("Toutes les règles sont à choisir.");
    setErreur("");
    onSubmit({
      poidsCC: Number(nombres.poidsCC),
      poidsTP: Number(nombres.poidsTP),
      poidsExamen: Number(nombres.poidsExamen),
      seuilValidationCours: Number(nombres.seuil),
      decimalesArrondi: Number(nombres.decimales),
      modeArrondi: arrondi,
      regleRattrapage: rattrapage,
      noteManquante: manquante,
      mentions: liste,
    });
  }

  return (
    <Formulaire
      onSubmit={handleSubmit}
      className="mt-4 space-y-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
    >
      <Groupe titre="Poids des épreuves dans la moyenne d'un cours">
        <p className="mt-1 text-sm text-navy/60">
          Zéro exclut le type d&rsquo;épreuve. Si un cours n&rsquo;en organise pas un, son poids se répartit sur les
          autres.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {POIDS.map(([cle, label]) => (
            <Field
              key={cle}
              label={label}
              htmlFor={cle}
              required
              hint={total > 0 ? `Soit ${nombre(Math.round((Number(nombres[cle]) / total) * 100))} %` : undefined}
            >
              <input
                id={cle}
                type="number"
                required
                min={0}
                max={VALEUR_MAX}
                step={0.001}
                inputMode="decimal"
                value={nombres[cle]}
                onChange={saisir(cle)}
                className={INPUT_CLASS}
              />
            </Field>
          ))}
        </div>
      </Groupe>

      <Groupe titre="Validation et arrondi">
        <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Field label="Moyenne minimale pour valider un cours" htmlFor="seuil" required>
            <input
              id="seuil"
              type="number"
              required
              min={0}
              max={VALEUR_MAX}
              step={0.001}
              inputMode="decimal"
              value={nombres.seuil}
              onChange={saisir("seuil")}
              className={INPUT_CLASS}
            />
          </Field>
          <Choix id="manquante" label="Note manquante" value={manquante} options={NOTES_MANQUANTES} onChange={setManquante} />
          <Choix id="rattrapage" label="Rattrapage" value={rattrapage} options={RATTRAPAGES} onChange={setRattrapage} />
          <Choix id="arrondi" label="Arrondi des moyennes" value={arrondi} options={ARRONDIS} onChange={setArrondi} />
          <Field label="Chiffres après la virgule" htmlFor="decimales" required>
            <select
              id="decimales"
              required
              value={nombres.decimales}
              onChange={saisir("decimales")}
              className={INPUT_CLASS}
            >
              <option value="" disabled>
                Choisir…
              </option>
              {[0, 1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Groupe>

      <Groupe titre="Mentions">
        <p className="mt-1 text-sm text-navy/60">
          Facultatif. Une mention s&rsquo;applique à partir de sa moyenne minimale.
        </p>
        {mentions.length > 0 && (
          <ul className="mt-3 space-y-3">
            {mentions.map((m, i) => (
              <li key={i} className="grid grid-cols-1 gap-3 rounded-xl bg-page p-3 sm:grid-cols-[1fr_9rem_auto] sm:items-end">
                <Field label="Mention" htmlFor={`mention-${i}`} required>
                  <input
                    id={`mention-${i}`}
                    required
                    maxLength={MENTION_LIBELLE_MAX}
                    value={m.libelle}
                    onChange={(e) => changerMention(i, { libelle: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="À partir de" htmlFor={`mention-seuil-${i}`} required>
                  <input
                    id={`mention-seuil-${i}`}
                    type="number"
                    required
                    min={0}
                    max={VALEUR_MAX}
                    step={0.001}
                    inputMode="decimal"
                    value={m.seuil}
                    onChange={(e) => changerMention(i, { seuil: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </Field>
                <button
                  type="button"
                  onClick={() => setMentions(mentions.filter((_, j) => j !== i))}
                  aria-label={`Retirer la mention ${m.libelle || i + 1}`}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        )}
        {mentions.length < MENTIONS_MAX && (
          <button
            type="button"
            onClick={() => setMentions([...mentions, { libelle: "", seuil: "" }])}
            className={`${SECONDARY_BUTTON_CLASS} mt-3`}
          >
            <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
            Ajouter une mention
          </button>
        )}
      </Groupe>

      <FormFooter validationError={erreur} submitting={false} submitLabel="Continuer" onCancel={onCancel} />
    </Formulaire>
  );
}
