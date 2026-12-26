"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import type { NoticeSaisie, PublicationDetail, TypePublication } from "@/lib/types/publications";
import {
  AUTEURS_MAX,
  NOM_MAX,
  NUMERO_REVUE_MAX,
  RESUME_MAX,
  REVUES,
  TITRE_MAX,
  TYPE_PUBLICATION_LABELS,
  TYPES_PUBLICATION,
} from "../_lib/publications";
import { Formulaire } from "@/components/formulaire/Formulaire";

const lireAuteurs = (texte: string) =>
  texte
    .split("\n")
    .map((a) => a.trim().replace(/\s+/g, " "))
    .filter(Boolean);

/** Notice d'une publication (création et modification). */
export function NoticeForm({
  initial,
  submitLabel,
  submitting,
  apiError,
  onSubmit,
  onCancel,
}: {
  initial?: PublicationDetail;
  submitLabel: string;
  submitting: boolean;
  apiError: string;
  onSubmit: (notice: NoticeSaisie) => void;
  onCancel: () => void;
}) {
  const [saisie, setSaisie] = useState({
    type: (initial?.type ?? "") as TypePublication | "",
    titre: initial?.titre ?? "",
    auteurs: initial?.auteurs.join("\n") ?? "",
    resume: initial?.resume ?? "",
    revue: initial?.revue ?? "",
    numeroRevue: initial?.numeroRevue ?? "",
  });
  const [manque, setManque] = useState("");
  const estRevue = saisie.type === "NUMERO_REVUE";
  // Une revue déjà enregistrée reste proposée si la liste de l'ISSEG a changé.
  const revues = initial?.revue && !REVUES.includes(initial.revue) ? [initial.revue, ...REVUES] : REVUES;

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (submitting || !saisie.type) return;
    const titre = saisie.titre.trim();
    const auteurs = lireAuteurs(saisie.auteurs);
    const numeroRevue = saisie.numeroRevue.trim();
    const probleme =
      titre.length < 2
        ? "Indiquez le titre."
        : auteurs.length === 0
          ? "Indiquez au moins un auteur."
          : auteurs.length > AUTEURS_MAX
            ? `${AUTEURS_MAX} auteurs au plus.`
            : auteurs.some((a) => a.length > NOM_MAX)
              ? `${NOM_MAX} caractères au plus par auteur.`
              : new Set(auteurs).size < auteurs.length
                ? "Le même auteur figure deux fois."
                : estRevue && !numeroRevue
                  ? "Indiquez le numéro de la revue."
                  : "";
    setManque(probleme);
    if (probleme) return;
    const resume = saisie.resume.trim();
    onSubmit({
      type: saisie.type,
      titre,
      auteurs,
      ...(resume ? { resume } : {}),
      ...(estRevue ? { revue: saisie.revue, numeroRevue } : {}),
    });
  }

  const champ = (nom: keyof typeof saisie) => ({
    id: nom,
    value: saisie[nom],
    onChange: (e: { target: { value: string } }) => setSaisie({ ...saisie, [nom]: e.target.value }),
    className: INPUT_CLASS,
  });

  return (
    <Formulaire onSubmit={enregistrer} className="mt-4 max-w-3xl rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <Field label="Type" htmlFor="type" required wide>
          <select required {...champ("type")}>
            <option value="" disabled>
              Choisir…
            </option>
            {TYPES_PUBLICATION.map((t) => (
              <option key={t} value={t}>
                {TYPE_PUBLICATION_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        {estRevue && (
          <>
            <Field label="Revue" htmlFor="revue" required>
              <select required {...champ("revue")}>
                <option value="" disabled>
                  Choisir…
                </option>
                {revues.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Numéro" htmlFor="numeroRevue" required>
              <input required maxLength={NUMERO_REVUE_MAX} placeholder="Vol. 3, n° 2" {...champ("numeroRevue")} />
            </Field>
          </>
        )}
        <Field label="Titre" htmlFor="titre" required wide>
          <input required maxLength={TITRE_MAX} {...champ("titre")} />
        </Field>
        <Field label="Auteurs" htmlFor="auteurs" hint="Un nom par ligne, dans l'ordre de signature." required wide>
          <textarea required rows={3} {...champ("auteurs")} />
        </Field>
        <Field label="Résumé" htmlFor="resume" hint="Facultatif." wide>
          <textarea rows={5} maxLength={RESUME_MAX} {...champ("resume")} />
        </Field>
      </fieldset>
      <FormFooter
        validationError={manque}
        apiError={apiError}
        submitting={submitting}
        submitLabel={submitLabel}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
