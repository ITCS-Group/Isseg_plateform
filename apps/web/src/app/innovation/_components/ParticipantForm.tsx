"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";
import type { IdentiteParticipant } from "@/lib/types/certifications";

const CHAMPS = ["nom", "prenom", "dateNaissance", "telephone", "email", "etablissement"] as const;
type Champ = (typeof CHAMPS)[number];

/** Identité d'un participant, qui n'a pas besoin de compte. */
export function ParticipantForm({
  initial,
  submitLabel,
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: IdentiteParticipant;
  submitLabel: string;
  submitting: boolean;
  error: string;
  onSubmit: (identite: IdentiteParticipant) => void;
  onCancel: () => void;
}) {
  const [valeurs, setValeurs] = useState(
    () => Object.fromEntries(CHAMPS.map((c) => [c, initial?.[c] ?? ""])) as Record<Champ, string>,
  );

  const champ = (nom: Champ) => ({
    id: nom,
    value: valeurs[nom],
    onChange: (e: { target: { value: string } }) => setValeurs((v) => ({ ...v, [nom]: e.target.value })),
    disabled: submitting,
    autoComplete: "off",
    className: INPUT_CLASS,
  });

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const v = Object.fromEntries(CHAMPS.map((c) => [c, valeurs[c].trim()])) as Record<Champ, string>;
    onSubmit({
      ...v,
      telephone: v.telephone || null,
      email: v.email || null,
      etablissement: v.etablissement || null,
    });
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <p className="text-sm text-navy/60">
        Le nom, le prénom et la date de naissance figurent sur le certificat : écrivez-les comme sur la pièce
        d&rsquo;identité.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Nom" htmlFor="nom" required>
          <input type="text" required maxLength={100} {...champ("nom")} />
        </Field>
        <Field label="Prénom" htmlFor="prenom" required>
          <input type="text" required maxLength={100} {...champ("prenom")} />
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
        <Field label="Établissement ou service" htmlFor="etablissement">
          <input type="text" maxLength={200} {...champ("etablissement")} />
        </Field>
        <Field label="Téléphone" htmlFor="telephone">
          <input
            type="tel"
            pattern="\+?[0-9 .\-]{6,25}"
            title="chiffres et espaces, par exemple +224 620 00 00 00"
            {...champ("telephone")}
          />
        </Field>
        <Field label="E-mail" htmlFor="email">
          <input type="email" maxLength={200} {...champ("email")} />
        </Field>
      </div>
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
