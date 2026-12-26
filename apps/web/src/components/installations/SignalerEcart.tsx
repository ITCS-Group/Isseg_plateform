"use client";

import { useState, type FormEvent } from "react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import type { Effectifs } from "@/lib/types/installations";
import { PRECISIONS_MAX } from "./installations";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Alerte de la Scolarité sur l'écart d'une section — POST /installations/alertes. */
export function SignalerEcart({ section }: { section: { id: string; libelle: string } }) {
  const { submitting, error, run, reset } = useSubmit();
  const [ouvert, setOuvert] = useState(false);
  const [message, setMessage] = useState("");
  const [envoye, setEnvoye] = useState<Effectifs | null>(null);

  async function signaler(e: FormEvent) {
    e.preventDefault();
    const resultat = await run<Effectifs>("/installations/alertes", "POST", {
      sectionId: section.id,
      message: message.trim() || undefined,
    });
    if (!resultat) return;
    setEnvoye(resultat);
    setOuvert(false);
    setMessage("");
  }

  if (!ouvert) {
    return (
      <>
        {envoye && (
          <SuccessMessage>
            Scolarité prévenue : {envoye.ecart} étudiant(s) non installé(s) sur {envoye.inscrits}.
          </SuccessMessage>
        )}
        <button
          type="button"
          onClick={() => setOuvert(true)}
          aria-label={`${envoye ? "Prévenir de nouveau" : "Prévenir"} la Scolarité pour ${section.libelle}`}
          className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
        >
          {envoye ? "Prévenir de nouveau la Scolarité" : "Prévenir la Scolarité"}
        </button>
      </>
    );
  }
  return (
    <Formulaire onSubmit={signaler} className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
      <Field
        label="Précisions"
        htmlFor={`precisions-${section.id}`}
        hint="Facultatif. La Scolarité reçoit les effectifs de la section et le lien vers les étudiants non installés."
      >
        <textarea
          id={`precisions-${section.id}`}
          rows={3}
          maxLength={PRECISIONS_MAX}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          disabled={submitting}
          className={INPUT_CLASS}
        />
      </Field>
      {error && <ErrorState message={error} />}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Envoi…" : "Envoyer l'alerte"}
        </button>
        <button
          type="button"
          onClick={() => {
            reset();
            setOuvert(false);
          }}
          disabled={submitting}
          className={SECONDARY_BUTTON_CLASS}
        >
          Annuler
        </button>
      </div>
    </Formulaire>
  );
}
