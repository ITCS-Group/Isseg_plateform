"use client";

import { useState, type FormEvent } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { CibleDiffusion, Diffusion, PublicCible, TypeCible } from "@/lib/types/diffusions";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { libelleCible, PUBLICS, TYPES_CIBLE } from "../_lib/diffusions";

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
  const [typeCible, setTypeCible] = useState<TypeCible>("DEPARTEMENT");
  const [ref, setRef] = useState("");
  const [publicCible, setPublicCible] = useState<PublicCible>("PERSONNEL");
  const [message, setMessage] = useState("");
  const [relecture, setRelecture] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const cibles = usePaginatedFetch<CibleDiffusion>("/diffusions/cibles", {
    token: accessToken,
    limit: 100,
    params: { typeCible },
    enabled: !!accessToken,
  });

  const proposees = cibles.status === "ready" ? (cibles.data ?? []) : [];
  const cible = proposees.find((c) => c.ref === ref);
  const visee = typeCible === "ROLE" ? null : publicCible;
  const deja = diffusions.find((d) => d.cibleRef === ref && d.publicCible === visee);

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !cible || pending) return;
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
            typeCible,
            cible: ref,
            ...(visee ? { publicCible: visee } : {}),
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
    <form onSubmit={envoyer} className="mt-4 rounded-xl border border-navy/10 bg-page p-3 md:p-4">
      {relecture && cible ? (
        <p className="text-sm text-navy">
          L&rsquo;acte sera diffusé à :{" "}
          <span className="font-medium">
            {libelleCible(typeCible, cible.libelle)}
            {visee && ` (${PUBLICS[visee].toLowerCase()})`}
          </span>
          . Chaque destinataire reçoit une notification et doit en accuser réception. Une diffusion ne se retire pas.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Diffuser à" htmlFor="type-cible">
            <select
              id="type-cible"
              value={typeCible}
              onChange={(e) => {
                setTypeCible(e.target.value as TypeCible);
                setRef("");
              }}
              className={INPUT_CLASS}
            >
              {(Object.keys(TYPES_CIBLE) as TypeCible[]).map((t) => (
                <option key={t} value={t}>
                  {TYPES_CIBLE[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Destinataires" htmlFor="cible" required>
            <select
              id="cible"
              required
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              disabled={cibles.status !== "ready"}
              className={INPUT_CLASS}
            >
              <option value="">
                {cibles.status === "loading" ? "Chargement…" : proposees.length === 0 ? "Aucun choix" : "Choisir"}
              </option>
              {proposees.map((c) => (
                <option key={c.ref} value={c.ref}>
                  {libelleCible(typeCible, c.libelle)}
                  {c.departement && ` (${c.departement})`}
                </option>
              ))}
            </select>
            {cibles.status === "error" && (
              <p className="mt-1 text-xs text-status-red" role="alert">
                {cibles.error}{" "}
                <button type="button" onClick={cibles.refetch} className="font-medium underline">
                  Réessayer
                </button>
              </p>
            )}
          </Field>
          {typeCible !== "ROLE" && (
            <Field label="Public" htmlFor="public-cible">
              <select
                id="public-cible"
                value={publicCible}
                onChange={(e) => setPublicCible(e.target.value as PublicCible)}
                className={INPUT_CLASS}
              >
                {(Object.keys(PUBLICS) as PublicCible[]).map((p) => (
                  <option key={p} value={p}>
                    {PUBLICS[p]}
                  </option>
                ))}
              </select>
            </Field>
          )}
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
        <button type="submit" disabled={pending || !cible} className={PRIMARY_BUTTON_CLASS}>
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
    </form>
  );
}
