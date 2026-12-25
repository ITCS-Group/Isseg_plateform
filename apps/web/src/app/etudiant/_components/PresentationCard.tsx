"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { PresentationNotes } from "@/lib/types/notes-etudiant";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
} from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { badgePresentation, delaiDepasse, SESSION_LABELS } from "../_lib/notes";
import { MotifForm } from "./MotifForm";
import { NotesEpreuves } from "./NotesEpreuves";

/**
 * Notes d'un cours présentées avant leur transmission à la section. Une seule
 * réponse, définitive : les deux choix demandent donc une confirmation. Pas de
 * nouvel essai automatique.
 */
export function PresentationCard({
  presentation: p,
  onAnswered,
}: {
  presentation: PresentationNotes;
  onAnswered: (message: string) => void;
}) {
  const { accessToken } = useAuthStore();
  const [choix, setChoix] = useState<"" | "VALIDE" | "CONTESTE">("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const clos = delaiDepasse(p);

  async function repondre(reponse: "VALIDE" | "CONTESTE", motif?: string) {
    if (!accessToken) return;
    setPending(true);
    setError("");
    try {
      await apiFetch(`/presentations-notes/${p.reponseId}/reponse`, {
        method: "POST",
        token: accessToken,
        body: { reponse, ...(motif ? { motif } : {}) },
      });
      onAnswered(
        reponse === "VALIDE"
          ? `Vous avez validé vos notes de ${p.coursTitre}.`
          : `Votre contestation pour ${p.coursTitre} a été transmise à l'enseignant.`,
      );
    } catch (e) {
      setError(mutationErrorMessage(e));
      setPending(false);
    }
  }

  function choisir(valeur: typeof choix) {
    setError("");
    setChoix(valeur);
  }

  return (
    <article className="rounded-2xl border border-navy/10 bg-white p-4 md:p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="break-words text-base font-semibold text-navy">{p.coursTitre}</h2>
          <p className="break-words text-sm text-navy/60">
            {p.coursCode} · {SESSION_LABELS[p.session]} · {p.anneeLibelle}
          </p>
          {p.numero > 1 && (
            <p className="mt-1 text-sm text-navy/60">Présentation n° {p.numero} : ce cours vous est présenté de nouveau.</p>
          )}
        </div>
        <div className="flex-shrink-0">
          <StatusBadge {...badgePresentation(p)} />
        </div>
      </div>

      <NotesEpreuves notes={p.notes} />

      {p.reponse === "EN_ATTENTE" ? (
        <p className="mt-3 text-sm text-navy/70">
          {clos
            ? `Le délai de réponse a pris fin le ${formatDateTime(p.echeance)}.`
            : `Réponse possible jusqu'au ${formatDateTime(p.echeance)}.`}
        </p>
      ) : (
        p.reponduLe && <p className="mt-3 text-sm text-navy/70">Réponse donnée le {formatDateTime(p.reponduLe)}.</p>
      )}

      {p.motif && (
        <div className="mt-3 rounded-xl bg-page p-3 text-sm text-navy">
          <p className="font-medium">Votre motif</p>
          <p className="mt-1 whitespace-pre-line break-words">{p.motif}</p>
        </div>
      )}
      {p.reponse === "CONTESTE" && (
        <div className="mt-3 rounded-xl bg-page p-3 text-sm text-navy">
          <p className="font-medium">Réponse de l&rsquo;enseignant</p>
          <p className="mt-1 whitespace-pre-line break-words">
            {p.traitement ?? "En attente : l'enseignant doit répondre avant de transmettre les notes."}
          </p>
        </div>
      )}

      {p.reponse === "EN_ATTENTE" && !clos && choix === "" && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={() => choisir("VALIDE")} className={PRIMARY_BUTTON_CLASS}>
            Mes notes sont exactes
          </button>
          <button type="button" onClick={() => choisir("CONTESTE")} className={SECONDARY_BUTTON_CLASS}>
            Contester
          </button>
        </div>
      )}
      {choix === "VALIDE" && (
        <>
          <ConfirmPanel
            id={`valider-${p.reponseId}`}
            title="Valider ces notes ?"
            confirmLabel="Valider mes notes"
            pendingLabel="Envoi…"
            pending={pending}
            tone="primary"
            onConfirm={() => repondre("VALIDE")}
            onCancel={() => choisir("")}
          >
            Votre réponse est définitive.
          </ConfirmPanel>
          {error && <ErrorState message={error} />}
        </>
      )}
      {choix === "CONTESTE" && (
        <MotifForm
          id={`motif-${p.reponseId}`}
          label="Motif de la contestation"
          hint="Indiquez l'épreuve concernée et ce qui vous semble inexact. Votre réponse est définitive."
          submitLabel="Envoyer la contestation"
          pending={pending}
          error={error}
          onSubmit={(motif) => repondre("CONTESTE", motif)}
          onCancel={() => choisir("")}
        />
      )}
    </article>
  );
}
