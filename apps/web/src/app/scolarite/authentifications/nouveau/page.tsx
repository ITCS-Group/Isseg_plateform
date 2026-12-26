"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { PAGE_AUTHENTIFICATIONS_SCOLARITE } from "@/components/authentifications/authentifications";
import type { AuthentificationDetail, CreerAuthentificationBody } from "@/lib/types/authentifications";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface Champ {
  cle: keyof CreerAuthentificationBody;
  label: string;
  /** Miroir de CreerAuthentificationDto. */
  max?: number;
  requis?: boolean;
  type?: "date";
  hint?: string;
  large?: boolean;
}

const DEMANDEUR: Champ[] = [
  { cle: "demandeur", label: "Personne ou organisme", max: 200, requis: true, large: true },
  { cle: "contactDemandeur", label: "Contact", max: 200, hint: "Adresse, téléphone ou e-mail pour répondre." },
  { cle: "referenceDemande", label: "Référence de la demande", max: 100, hint: "Celle de la lettre reçue." },
];

const DIPLOME: Champ[] = [
  { cle: "nom", label: "Nom", max: 100, requis: true },
  { cle: "prenom", label: "Prénom", max: 100, requis: true },
  { cle: "intitule", label: "Intitulé", max: 300, requis: true, large: true },
  { cle: "numero", label: "Numéro", max: 60 },
  { cle: "dateNaissance", label: "Date de naissance", type: "date" },
  { cle: "mention", label: "Mention", max: 100 },
  { cle: "anneeUniversitaire", label: "Année universitaire", max: 50, hint: "Par exemple 2025-2026." },
];

/** Enregistrement de la demande d'un tiers — POST /authentifications-diplomes. */
export default function NouvelleAuthentificationPage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const [valeurs, setValeurs] = useState<Partial<Record<keyof CreerAuthentificationBody, string>>>({});

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    const body = Object.fromEntries(
      Object.entries(valeurs)
        .map(([cle, v]) => [cle, v.trim()])
        .filter(([, v]) => v !== ""),
    );
    const demande = await run<AuthentificationDetail>("/authentifications-diplomes", "POST", body);
    if (demande) router.push(`${PAGE_AUTHENTIFICATIONS_SCOLARITE}/${demande.id}`);
  }

  const groupe = (titre: string, aide: string, champs: Champ[]) => (
    <fieldset className="min-w-0">
      <legend className="text-base font-semibold text-navy">{titre}</legend>
      <p className="mt-1 text-sm text-navy/60">{aide}</p>
      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {champs.map((c) => (
          <div key={c.cle} className={c.large ? "lg:col-span-2" : undefined}>
            <Field label={c.label} htmlFor={c.cle} required={c.requis} hint={c.hint}>
              <input
                id={c.cle}
                type={c.type ?? "text"}
                required={c.requis}
                maxLength={c.max}
                value={valeurs[c.cle] ?? ""}
                onChange={(e) => setValeurs({ ...valeurs, [c.cle]: e.target.value })}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
        ))}
      </div>
    </fieldset>
  );

  return (
    <div>
      <BackLink href={PAGE_AUTHENTIFICATIONS_SCOLARITE} label="Retour aux demandes" />
      <div className="mt-3">
        <PageHeader
          title="Nouvelle demande d'authentification"
          description="La demande ne se modifie plus après son enregistrement."
        />
      </div>
      <Formulaire
        onSubmit={enregistrer}
        className="mt-6 max-w-4xl space-y-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      >
        {groupe("Demandeur", "Qui veut savoir si le diplôme est authentique.", DEMANDEUR)}
        {groupe(
          "Diplôme présenté",
          "Recopiez ce qui est écrit sur le diplôme, même si cela semble faux. Laissez vide ce qui n'y figure pas.",
          DIPLOME,
        )}
        <FormFooter
          validationError=""
          apiError={error}
          submitting={submitting}
          submitLabel="Enregistrer la demande"
          onCancel={() => router.push(PAGE_AUTHENTIFICATIONS_SCOLARITE)}
        />
      </Formulaire>
    </div>
  );
}
