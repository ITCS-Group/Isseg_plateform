"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { erreurSaisie, lireCode, PAGE_VERIFICATION } from "./_lib/verification";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { useSaisieAnticipee } from "@/lib/useSaisieAnticipee";

/** Vérification sans lecteur de QR code : le lien ou le code imprimé est saisi à la main. */
export default function SaisieVerificationPage() {
  const router = useRouter();
  const [saisie, setSaisie] = useState("");
  const [erreur, setErreur] = useState("");
  useSaisieAnticipee({ code: setSaisie });

  function verifier(e: FormEvent) {
    e.preventDefault();
    const code = lireCode(saisie);
    if (code) router.push(`${PAGE_VERIFICATION}/${code}`);
    else setErreur(erreurSaisie(saisie));
  }

  return (
    <>
      <PageHeader
        title="Vérifier un document"
        description="Scannez le QR code imprimé en bas du document, ou recopiez le lien écrit à côté."
      />
      <Formulaire onSubmit={verifier} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <Field
          label="Lien ou code du document"
          htmlFor="code"
          hint="Le code est la fin du lien, pas le numéro du document. Respectez les majuscules et les minuscules."
          required
        >
          <input
            id="code"
            required
            maxLength={300}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={saisie}
            onChange={(e) => {
              setSaisie(e.target.value);
              setErreur("");
            }}
            aria-invalid={!!erreur}
            aria-describedby={erreur ? "erreur-code" : undefined}
            className={INPUT_CLASS}
          />
        </Field>
        {erreur && (
          <p id="erreur-code" role="alert" className="mt-2 text-sm text-status-red">
            {erreur}
          </p>
        )}
        <button type="submit" className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}>
          Vérifier
        </button>
      </Formulaire>
    </>
  );
}
