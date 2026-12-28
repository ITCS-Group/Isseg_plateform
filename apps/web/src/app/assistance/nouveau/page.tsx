"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";
import type { RequeteResponseDto } from "@/lib/types/support-it";
import { API_REQUETES, DESCRIPTION_MIN, NATURE_LABELS, NATURES, PAGE_ASSISTANCE } from "../_lib/assistance";

/** Demande d'aide au service informatique — POST /requetes. L'API choisit le sous-service selon la nature. */
export default function NouvelleRequetePage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const [nature, setNature] = useState("");
  const [description, setDescription] = useState("");

  async function envoyer() {
    if (submitting) return;
    const creee = await run<RequeteResponseDto>(API_REQUETES, "POST", { nature, description: description.trim() });
    if (creee) router.push(`${PAGE_ASSISTANCE}/${creee.id}`);
  }

  return (
    <div>
      <BackLink href={PAGE_ASSISTANCE} label="Retour aux requêtes" />
      <div className="mt-3">
        <PageHeader
          title="Demander de l'aide"
          description="Panne, connexion, compte, logiciel : votre requête arrive directement au bon service informatique."
        />
      </div>
      <Formulaire
        onSubmit={() => void envoyer()}
        className="mt-6 max-w-3xl rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      >
        <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-4">
          <Field label="De quoi s'agit-il ?" htmlFor="nature" required hint="Choisissez « Autre demande » en cas de doute.">
            <select
              id="nature"
              required
              value={nature}
              onChange={(e) => setNature(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="" disabled>
                Choisir…
              </option>
              {NATURES.map((n) => (
                <option key={n} value={n}>
                  {NATURE_LABELS[n]}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Que se passe-t-il ?"
            htmlFor="description"
            required
            hint="Indiquez la salle ou le poste concerné. N'écrivez jamais un mot de passe."
          >
            <textarea
              id="description"
              required
              minLength={DESCRIPTION_MIN}
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        </fieldset>
        <FormFooter
          validationError=""
          // Panne réseau : la requête a pu partir, un second envoi ferait doublon.
          apiError={
            error.startsWith("Erreur réseau")
              ? "Erreur réseau : vérifiez dans la liste des requêtes que la vôtre n'est pas déjà partie avant de recommencer."
              : error
          }
          submitting={submitting}
          submitLabel="Envoyer la requête"
          onCancel={() => router.push(PAGE_ASSISTANCE)}
        />
      </Formulaire>
    </div>
  );
}
