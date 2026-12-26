"use client";

import { useState, type FormEvent } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { Diffusion } from "@/lib/types/diffusions";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { ChampsCible, useChoixCible } from "./ChoixCible";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Miroir de DiffuserActeDto (API). */
const MESSAGE_MAX = 2000;

const SANS_REPONSE =
  "Pas de réponse du serveur : la diffusion est peut-être déjà partie. Actualisez la liste des diffusions avant de recommencer.";

/** Diffusion d'un acte à une fonction, un département ou une section — POST /courriers/:id/diffusions. */
export function DiffusionForm({
  acteId,
  diffusions,
  onDone,
  onCancel,
}: {
  acteId: string;
  /** Diffusions déjà connues de l'acte, pour signaler une cible déjà servie. */
  diffusions: Diffusion[];
  onDone: (diffusion: Diffusion) => void;
  onCancel: () => void;
}) {
  const { accessToken } = useAuthStore();
  const choix = useChoixCible();
  const [message, setMessage] = useState("");
  const [relecture, setRelecture] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const deja = diffusions.find(choix.vise);

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !choix.cible || pending) return;
    if (!relecture) {
      setRelecture(true);
      return;
    }
    setPending(true);
    setError("");
    try {
      onDone(
        await apiFetch<Diffusion>(`/courriers/${acteId}/diffusions`, {
          method: "POST",
          token: accessToken,
          body: {
            ...choix.corps,
            ...(message.trim() ? { message: message.trim() } : {}),
          },
        }),
      );
    } catch (err) {
      // Pas de clé d'idempotence : un second envoi notifierait tout le monde deux fois.
      const incertain = !(err instanceof ApiError) || err.status >= 500;
      setError(incertain ? SANS_REPONSE : mutationErrorMessage(err));
      setRelecture(false);
      setPending(false);
    }
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 rounded-xl border border-navy/10 bg-page p-3 md:p-4">
      {relecture && choix.cible ? (
        <p className="text-sm text-navy">
          L&rsquo;acte sera diffusé à : <span className="font-medium">{choix.enClair}</span>
          . Chaque destinataire reçoit une notification et doit en accuser réception. Une diffusion ne se retire pas.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <ChampsCible choix={choix} />
          <Field label="Message" htmlFor="message-diffusion" hint="Sans message, l'objet de l'acte est repris." wide>
            <textarea
              id="message-diffusion"
              rows={2}
              maxLength={MESSAGE_MAX}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
      )}
      {deja && (
        <p className="mt-3 text-sm text-status-orange">
          Déjà diffusé à ces destinataires le {formatDate(deja.createdAt)}. Ils seraient notifiés une seconde fois.
        </p>
      )}
      {error && <ErrorState message={error} />}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Envoi…" : relecture ? "Confirmer la diffusion" : "Continuer"}
        </button>
        <button
          type="button"
          onClick={() => (relecture ? setRelecture(false) : onCancel())}
          disabled={pending}
          className={SECONDARY_BUTTON_CLASS}
        >
          Revenir
        </button>
      </div>
    </Formulaire>
  );
}
