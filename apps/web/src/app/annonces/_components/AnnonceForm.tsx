"use client";

import { useState, type FormEvent } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { Annonce } from "@/lib/types/diffusions";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { ChampsCible, useChoixCible } from "@/app/courrier/_components/ChoixCible";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Miroirs d'EmettreDiffusionDto (API). */
const TITRE_MAX = 200;
const MESSAGE_MAX = 2000;

const SANS_REPONSE =
  "Pas de réponse du serveur : l'annonce est peut-être déjà partie. Actualisez la liste avant de recommencer.";

/** Envoi d'une annonce à une fonction, un département ou une section — POST /diffusions. */
export function AnnonceForm({
  annonces,
  onDone,
  onCancel,
}: {
  /** Annonces affichées, pour signaler un envoi qui en répète un autre. */
  annonces: Annonce[];
  onDone: (annonce: Annonce) => void;
  onCancel: () => void;
}) {
  const { accessToken } = useAuthStore();
  const choix = useChoixCible();
  const [titre, setTitre] = useState("");
  const [message, setMessage] = useState("");
  const [requiertAccuse, setRequiertAccuse] = useState(true);
  const [relecture, setRelecture] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const complet = !!choix.cible && !!titre.trim() && !!message.trim();
  const deja = annonces.find((a) => a.titre === titre.trim() && choix.vise(a));

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !complet || pending) return;
    if (!relecture) {
      setRelecture(true);
      return;
    }
    setPending(true);
    setError("");
    try {
      onDone(
        await apiFetch<Annonce>("/diffusions", {
          method: "POST",
          token: accessToken,
          body: { ...choix.corps, titre: titre.trim(), message: message.trim(), requiertAccuse },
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
    <Formulaire
      onSubmit={envoyer}
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-nouvelle-annonce"
    >
      <h2 id="titre-nouvelle-annonce" className="text-base font-semibold text-navy">
        {relecture ? "Relire avant l'envoi" : "Nouvelle annonce"}
      </h2>
      {relecture ? (
        <div className="mt-3 text-sm text-navy">
          <div className="rounded-xl border border-navy/10 bg-page p-3">
            <p className="break-words font-medium">{titre.trim()}</p>
            <p className="mt-1 whitespace-pre-line break-words">{message.trim()}</p>
          </div>
          <p className="mt-3">
            Destinataires : <span className="font-medium">{choix.enClair}</span>.{" "}
            {requiertAccuse
              ? "Chacun reçoit une notification et doit en accuser réception."
              : "Chacun reçoit une notification, sans accusé à donner."}{" "}
            Une annonce envoyée ne se modifie pas et ne se retire pas.
          </p>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <ChampsCible choix={choix} />
          <Field label="Titre" htmlFor="titre-annonce" required wide>
            <input
              id="titre-annonce"
              required
              maxLength={TITRE_MAX}
              value={titre}
              onChange={(e) => setTitre(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
          <Field label="Message" htmlFor="message-annonce" required wide>
            <textarea
              id="message-annonce"
              required
              rows={5}
              maxLength={MESSAGE_MAX}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
          <label className="flex items-start gap-2 text-sm text-navy md:col-span-2">
            <input
              type="checkbox"
              checked={requiertAccuse}
              onChange={(e) => setRequiertAccuse(e.target.checked)}
              className="mt-0.5 h-4 w-4 flex-shrink-0 accent-navy"
            />
            Demander à chacun de confirmer qu&rsquo;il en a pris connaissance
          </label>
        </div>
      )}
      {deja && (
        <p className="mt-3 text-sm text-status-orange">
          Une annonce de même titre a déjà été envoyée à ces destinataires le {formatDateTime(deja.createdAt)}. Ils
          seraient notifiés une seconde fois.
        </p>
      )}
      {error && <ErrorState message={error} />}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Envoi…" : relecture ? "Envoyer l'annonce" : "Continuer"}
        </button>
        <button
          type="button"
          onClick={() => (relecture ? setRelecture(false) : onCancel())}
          disabled={pending}
          className={SECONDARY_BUTTON_CLASS}
        >
          {relecture ? "Modifier" : "Abandonner"}
        </button>
      </div>
    </Formulaire>
  );
}
