"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { formatMontant } from "@/app/finance/_lib/engagements";
import { Formulaire } from "@/components/formulaire/Formulaire";
import type { CandidatureDetail, IdentiteCandidat } from "@/lib/types/admission-master";

const CHAMPS = [
  "nom",
  "prenom",
  "dateNaissance",
  "telephone",
  "email",
  "diplome",
  "etablissement",
  "referencePaiement",
] as const;
type Champ = (typeof CHAMPS)[number];

/** Identité, diplôme et frais d'un candidat, à l'enregistrement comme à la correction. */
export function CandidatForm({
  initial,
  fraisDossier,
  submitLabel,
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: CandidatureDetail;
  fraisDossier: number | null;
  submitLabel: string;
  submitting: boolean;
  error: string;
  onSubmit: (identite: IdentiteCandidat) => void;
  onCancel: () => void;
}) {
  const [valeurs, setValeurs] = useState(
    () => Object.fromEntries(CHAMPS.map((c) => [c, initial?.[c] ?? ""])) as Record<Champ, string>,
  );
  const [accord, setAccord] = useState(false);
  const accordDonne = initial?.fraisAcceptesLe;

  const champ = (nom: Champ) => ({
    id: nom,
    value: valeurs[nom],
    onChange: (e: { target: { value: string } }) => setValeurs((v) => ({ ...v, [nom]: e.target.value })),
    disabled: submitting,
    className: INPUT_CLASS,
  });

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const v = Object.fromEntries(CHAMPS.map((c) => [c, valeurs[c].trim()])) as Record<Champ, string>;
    onSubmit({
      ...v,
      email: v.email || null,
      etablissement: v.etablissement || null,
      referencePaiement: v.referencePaiement || null,
      ...(accord && { fraisAcceptes: true as const }),
    });
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Nom" htmlFor="nom" required>
          <input type="text" required maxLength={100} autoComplete="off" {...champ("nom")} />
        </Field>
        <Field label="Prénom" htmlFor="prenom" required>
          <input type="text" required maxLength={100} autoComplete="off" {...champ("prenom")} />
        </Field>
        <Field label="Date de naissance" htmlFor="dateNaissance" required>
          <input
            type="date"
            required
            min="1930-01-01"
            max={new Date().toISOString().slice(0, 10)}
            {...champ("dateNaissance")}
          />
        </Field>
        <Field label="Téléphone" htmlFor="telephone" required>
          <input
            type="tel"
            required
            pattern="\+?[0-9 .\-]{6,25}"
            title="chiffres et espaces, par exemple +224 620 00 00 00"
            autoComplete="off"
            {...champ("telephone")}
          />
        </Field>
        <Field label="E-mail" htmlFor="email">
          <input type="email" maxLength={200} autoComplete="off" {...champ("email")} />
        </Field>
        <Field label="Dernier diplôme obtenu" htmlFor="diplome" required>
          <input
            type="text"
            required
            minLength={2}
            maxLength={200}
            placeholder="Ex. licence en sociologie, 2024"
            {...champ("diplome")}
          />
        </Field>
        <Field label="Établissement du diplôme" htmlFor="etablissement">
          <input type="text" maxLength={200} {...champ("etablissement")} />
        </Field>
        {fraisDossier !== null && (
          <Field
            label="Référence du reçu des frais"
            htmlFor="referencePaiement"
            hint="Peut être ajoutée plus tard, avant de déclarer le dossier recevable."
          >
            <input type="text" maxLength={100} {...champ("referencePaiement")} />
          </Field>
        )}
      </div>

      {fraisDossier !== null &&
        (accordDonne ? (
          <p className="mt-4 text-sm text-navy/70">
            Le candidat a accepté le {formatDate(accordDonne)} que les frais ne soient pas remboursés.
          </p>
        ) : (
          <label className="mt-4 flex items-start gap-2 text-sm text-navy">
            <input
              id="accord-frais"
              type="checkbox"
              // À la correction, l'accord peut rester à obtenir : le dossier est alors incomplet.
              required={!initial}
              checked={accord}
              onChange={(e) => setAccord(e.target.checked)}
              disabled={submitting}
              className="mt-0.5 h-4 w-4 flex-shrink-0 accent-navy"
            />
            <span>
              Le candidat accepte que les frais de dossier, {formatMontant(String(fraisDossier))}, ne soient pas
              remboursés. La date de cet accord est enregistrée.
            </span>
          </label>
        ))}

      <FormFooter
        validationError=""
        apiError={error}
        submitting={submitting}
        submitLabel={submitLabel}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
