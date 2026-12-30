"use client";

import { useState } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { SECONDARY_BUTTON_CLASS, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import { AttestationFormation } from "@/app/it/_components/AttestationFormation";
import type {
  CoursSupportITResponseDto,
  InscriptionCoursSupportITResponseDto,
  StatutInscriptionCoursSupportIT,
} from "@/lib/types/support-it";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";

const BADGES: Record<StatutInscriptionCoursSupportIT, { label: string; className: string }> = {
  EN_COURS: { label: "Vous êtes inscrit(e)", className: "bg-status-neutral/10 text-status-neutral" },
  TERMINE: { label: "Terminée", className: "bg-status-green/10 text-status-green" },
  ABANDONNE: { label: "Abandonnée", className: "bg-status-red/10 text-status-red" },
};

/** Un cours et l'inscription du compte — POST /cours-support-it/:id/inscriptions. */
function CarteFormation({
  cours: c,
  inscription,
  onInscrit,
  onActualiser,
}: {
  cours: CoursSupportITResponseDto;
  inscription?: InscriptionCoursSupportITResponseDto;
  onInscrit: () => void;
  onActualiser: () => void;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [confirme, setConfirme] = useState(false);

  async function inscrire() {
    if ((await run(`/cours-support-it/${c.id}/inscriptions`, "POST")) === null) return;
    setConfirme(false);
    onInscrit();
  }

  return (
    <li className="rounded-2xl border border-navy/10 bg-white p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="break-words font-medium text-navy">{c.titre}</h2>
          <p className="mt-0.5 break-words text-sm text-navy/70">
            {c.niveau} · {c.duree} minutes
          </p>
        </div>
        <div className="flex-shrink-0">
          {inscription ? (
            <StatusBadge {...BADGES[inscription.statut]} />
          ) : (
            !confirme && (
              <button
                type="button"
                onClick={() => setConfirme(true)}
                aria-label={`S'inscrire à ${c.titre}`}
                className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}
              >
                S&rsquo;inscrire
              </button>
            )
          )}
        </div>
      </div>
      <p className="mt-2 whitespace-pre-line break-words text-sm text-navy/70">{c.contenu}</p>
      {inscription?.reussite === false && (
        <p className="mt-2 text-sm text-navy/70">Formation terminée sans réussite : aucune attestation n&rsquo;est délivrée.</p>
      )}
      {inscription?.reussite && (
        <AttestationFormation inscription={inscription} peutDemander={false} onChange={onActualiser} />
      )}
      {confirme && !inscription && (
        <ConfirmPanel
          id={`formation-${c.id}`}
          title={`S'inscrire à « ${c.titre} » ?`}
          confirmLabel="Confirmer l'inscription"
          pendingLabel="Inscription…"
          pending={submitting}
          tone="primary"
          onConfirm={() => void inscrire()}
          onCancel={() => {
            reset();
            setConfirme(false);
          }}
        >
          Pour vous désinscrire ensuite, contactez le service informatique.
        </ConfirmPanel>
      )}
      {error && <ErrorState message={error} />}
    </li>
  );
}

/** Cours du service informatique — GET /cours-support-it, avec les inscriptions du compte. */
export default function FormationsPage() {
  const { accessToken, user } = useAuthStore();
  const cours = usePaginatedFetch<CoursSupportITResponseDto>("/cours-support-it", {
    token: accessToken,
    limit: 20,
    enabled: !!accessToken,
  });
  // ADMIN et RESPONSABLE_IT reçoivent celles de tous : seules les leurs sont gardées ici.
  // Au-delà de 100, l'API refuse elle-même une seconde inscription.
  const inscriptions = usePaginatedFetch<InscriptionCoursSupportITResponseDto>("/inscriptions-support-it", {
    token: accessToken,
    limit: 100,
    enabled: !!accessToken,
  });
  const [message, setMessage] = useState("");

  const miennes = new Map(
    (inscriptions.data ?? []).filter((i) => i.participantId === user?.id).map((i) => [i.coursId, i]),
  );
  const erreur = cours.status === "error" ? cours.error : inscriptions.status === "error" ? inscriptions.error : "";
  const pret = cours.status === "ready" && !!inscriptions.data;

  return (
    <div>
      <PageHeader
        title="Formations informatiques"
        description="Cours proposés au personnel par le service informatique."
      />
      <div aria-live="polite">{message && <SuccessMessage>{message}</SuccessMessage>}</div>

      {erreur ? (
        <ErrorState
          message={erreur}
          onRetry={() => {
            cours.refetch();
            inscriptions.refetch();
          }}
        />
      ) : !pret ? (
        <LoadingState label="Chargement des formations…" />
      ) : cours.data?.length === 0 ? (
        <EmptyState message="Aucune formation proposée pour le moment." />
      ) : (
        <>
          <ul className="mt-6 space-y-3">
            {cours.data?.map((c) => (
              <CarteFormation
                key={c.id}
                cours={c}
                inscription={miennes.get(c.id)}
                onActualiser={inscriptions.refetch}
                onInscrit={() => {
                  setMessage(`Inscription à « ${c.titre} » enregistrée.`);
                  inscriptions.refetch();
                }}
              />
            ))}
          </ul>
          {cours.meta && <PaginationBar meta={cours.meta} onPageChange={cours.setPage} itemLabel="formation(s)" />}
        </>
      )}
    </div>
  );
}
