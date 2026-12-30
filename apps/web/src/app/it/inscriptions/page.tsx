"use client";

import { useState } from "react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { AttestationFormation } from "@/app/it/_components/AttestationFormation";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { useAuthStore } from "@/lib/auth";
import { hasCapability } from "@/lib/support-it-permissions";
import type {
  EvaluationSupportITResponseDto,
  InscriptionCoursSupportITResponseDto,
  StatutInscriptionCoursSupportIT,
} from "@/lib/types/support-it";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";

const BADGES: Record<StatutInscriptionCoursSupportIT, { label: string; className: string }> = {
  EN_COURS: { label: "En cours", className: "bg-status-neutral/10 text-status-neutral" },
  TERMINE: { label: "Terminée", className: "bg-status-green/10 text-status-green" },
  ABANDONNE: { label: "Abandonnée", className: "bg-status-red/10 text-status-red" },
};

/** Note et réussite d'un participant — POST /inscriptions-support-it/:id/evaluation, une seule fois. */
function EvaluationForm({
  inscription,
  onDone,
  onCancel,
}: {
  inscription: InscriptionCoursSupportITResponseDto;
  onDone: (evaluation: EvaluationSupportITResponseDto) => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [note, setNote] = useState("");
  const [statutReussite, setStatutReussite] = useState(false);

  async function evaluer() {
    if (submitting) return;
    const evaluation = await run<EvaluationSupportITResponseDto>(
      `/inscriptions-support-it/${inscription.id}/evaluation`,
      "POST",
      { note: Number(note), statutReussite },
    );
    if (evaluation) onDone(evaluation);
  }

  return (
    <Formulaire
      onSubmit={() => void evaluer()}
      aria-label={`Évaluation de ${inscription.participantPrenom} ${inscription.participantNom}`}
      className="mt-4 rounded-xl border border-navy/10 bg-page p-3"
    >
      <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Note sur 20" htmlFor="note-evaluation" required>
          <input
            id="note-evaluation"
            type="number"
            inputMode="decimal"
            required
            min={0}
            max={20}
            step="any"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <label className="flex min-h-[2.75rem] items-center gap-2 text-sm text-navy sm:mt-6">
          <input
            type="checkbox"
            checked={statutReussite}
            onChange={(e) => setStatutReussite(e.target.checked)}
            className="h-4 w-4 accent-navy"
          />
          Réussite
        </label>
      </fieldset>
      <p className="mt-2 text-xs text-navy/60">Une évaluation validée ne se modifie plus.</p>
      {error && <ErrorState message={error} />}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Envoi…" : "Valider l'évaluation"}
        </button>
        <button type="button" onClick={onCancel} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
      </div>
    </Formulaire>
  );
}

/**
 * Inscriptions aux cours — GET /inscriptions-support-it : toutes pour
 * RESPONSABLE_IT et ADMIN, les siennes pour les autres. Une réussite donne une
 * attestation numérotée, dont le PDF est préparé en différé.
 */
export default function ItInscriptionsPage() {
  const { accessToken, user } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<InscriptionCoursSupportITResponseDto>(
    "/inscriptions-support-it",
    { token: accessToken, limit: 20, enabled: !!accessToken },
  );
  const [evaluee, setEvaluee] = useState("");
  const [resultat, setResultat] = useState<{ nom: string; reussite: boolean; numero?: string } | null>(null);
  const evalue = hasCapability(user?.roles ?? [], "evaluations", "create");

  return (
    <div className="p-4 md:p-6">
      <PageHeader title="Inscriptions" description="Participants aux cours du support informatique." />

      <div aria-live="polite">
        {resultat && (
          <SuccessMessage>
            Évaluation de {resultat.nom} enregistrée.
            {resultat.numero && ` Attestation n° ${resultat.numero} : le PDF est en préparation.`}
            {resultat.reussite &&
              !resultat.numero &&
              " L'attestation n'a pas pu être numérotée : le registre des attestations de formation informatique doit d'abord être créé par l'administration."}
          </SuccessMessage>
        )}
      </div>

      {status === "loading" && <LoadingState label="Chargement des inscriptions…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Aucune inscription pour le moment." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((i) => {
              const nom = `${i.participantPrenom} ${i.participantNom}`;
              return (
                <li key={i.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="break-words font-medium text-navy">{nom}</p>
                      <p className="mt-0.5 break-words text-sm text-navy/70">{i.coursTitre}</p>
                      <p className="mt-0.5 text-xs text-navy/60">
                        Inscription du {formatDate(i.createdAt)} · Progression {i.progression} %
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-3">
                      <StatusBadge {...BADGES[i.statut]} />
                      {evalue && i.statut === "EN_COURS" && evaluee !== i.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setResultat(null);
                            setEvaluee(i.id);
                          }}
                          aria-label={`Évaluer ${nom}`}
                          className={SECONDARY_BUTTON_CLASS}
                        >
                          Évaluer
                        </button>
                      )}
                    </div>
                  </div>
                  {i.reussite && <AttestationFormation inscription={i} peutDemander={evalue} onChange={refetch} />}
                  {evaluee === i.id && (
                    <EvaluationForm
                      inscription={i}
                      onDone={(e) => {
                        setEvaluee("");
                        setResultat({ nom, reussite: e.statutReussite, numero: e.attestation?.numeroReference });
                        refetch();
                      }}
                      onCancel={() => setEvaluee("")}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="inscription(s)" />}
        </>
      )}
    </div>
  );
}
