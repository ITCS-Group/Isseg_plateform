"use client";

import { useEffect, useState, type FormEvent } from "react";
import { RefreshCw } from "lucide-react";
import type { SignalementScolariteDetail } from "@/lib/types/signalements";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { COMMENTAIRE_MAX, DESTINATAIRE_MAX, MOTIF_CLOTURE_MAX } from "../_lib/signalements";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface SignalementActionsProps {
  signalement: SignalementScolariteDetail;
  /** Reçoit le signalement renvoyé par l'API après une action réussie. */
  onDone: (message: string, signalement: SignalementScolariteDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
}

/**
 * Transmission (signalement ouvert) et clôture motivée (ouvert ou transmis).
 * Un refus laisse la saisie en place ; l'agent actualise lui-même s'il vient
 * d'une modification concurrente.
 */
export function SignalementActions({ signalement: s, onDone, onRefresh, refreshing }: SignalementActionsProps) {
  const { submitting, error, run, reset } = useSubmit();
  const [destinataire, setDestinataire] = useState("");
  const [commentaire, setCommentaire] = useState("");
  const [cloture, setCloture] = useState(false);

  // Une autre version du signalement rend caducs le refus affiché et la clôture en cours.
  useEffect(() => {
    reset();
    setCloture(false);
  }, [s.version, reset]);

  if (s.statut === "CLOS") return null;

  // Aucun destinataire n'est prévu par défaut pour une bourse.
  const destinataireRequis = s.type === "BOURSE";

  async function executer(action: "transmission" | "cloture", message: string, body: Record<string, unknown>) {
    const resultat = await run<SignalementScolariteDetail>(`/signalements-scolarite/${s.id}/${action}`, "POST", {
      version: s.version,
      ...body,
    });
    if (resultat) onDone(message, resultat);
  }

  function transmettre(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    executer("transmission", "Signalement transmis.", {
      ...(destinataire.trim() ? { destinataire: destinataire.trim() } : {}),
      ...(commentaire.trim() ? { commentaire: commentaire.trim() } : {}),
    });
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-suite">
      <h2 id="titre-suite" className="text-base font-semibold text-navy">
        Suite à donner
      </h2>
      <p className="mt-1 text-sm text-navy/60">
        {s.statut === "OUVERT"
          ? "Transmettez le signalement au service compétent, ou répondez directement en le clôturant."
          : "Clôturez le signalement une fois la réponse du service reçue."}{" "}
        La fiche de l&rsquo;étudiant n&rsquo;est pas modifiée automatiquement.
      </p>

      {!cloture && s.statut === "OUVERT" && (
        <Formulaire onSubmit={transmettre}>
          <div className="mt-3 grid grid-cols-1 gap-4">
            <Field
              label="Transmettre à"
              htmlFor="destinataire"
              hint={
                destinataireRequis
                  ? "Service ou personne qui suit les bourses. L'étudiant verra ce nom."
                  : "Vide : le service prévu pour l'état civil. L'étudiant verra ce nom."
              }
              required={destinataireRequis}
            >
              <input
                id="destinataire"
                required={destinataireRequis}
                maxLength={DESTINATAIRE_MAX}
                autoComplete="off"
                value={destinataire}
                onChange={(e) => setDestinataire(e.target.value)}
                disabled={submitting}
                className={INPUT_CLASS}
              />
            </Field>
            <Field
              label="Observations"
              htmlFor="commentaire"
              hint="Facultatif : référence du bordereau, par exemple. N'y mettez rien de confidentiel."
            >
              <textarea
                id="commentaire"
                rows={2}
                maxLength={COMMENTAIRE_MAX}
                value={commentaire}
                onChange={(e) => setCommentaire(e.target.value)}
                disabled={submitting}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
          >
            {submitting ? "Transmission…" : "Transmettre"}
          </button>
        </Formulaire>
      )}

      {!cloture && (
        <button
          type="button"
          onClick={() => {
            reset();
            setCloture(true);
          }}
          disabled={submitting}
          className={`${s.statut === "OUVERT" ? SECONDARY_BUTTON_CLASS : PRIMARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
        >
          Clôturer avec une réponse
        </button>
      )}

      {cloture && (
        <MotifForm
          id="motif-cloture"
          label="Réponse à l'étudiant"
          hint="Corrigé, non fondé, réponse du service… L'étudiant la reçoit telle quelle. La clôture est définitive."
          max={MOTIF_CLOTURE_MAX}
          submitLabel="Clôturer le signalement"
          pending={submitting}
          error=""
          onSubmit={(motif) => executer("cloture", "Signalement clos.", { motif })}
          onCancel={() => {
            reset();
            setCloture(false);
          }}
        />
      )}

      {error && (
        <>
          <ErrorState message={error} />
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
          >
            <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
            {refreshing ? "Actualisation…" : "Actualiser le signalement"}
          </button>
        </>
      )}
    </section>
  );
}
