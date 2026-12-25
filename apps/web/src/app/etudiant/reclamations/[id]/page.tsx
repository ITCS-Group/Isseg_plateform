"use client";

import { useAuthStore } from "@/lib/auth";
import type { ReclamationNotesDetail } from "@/lib/types/notes-etudiant";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { EPREUVE_LABELS, formatNote, RECLAMATION_BADGES, SESSION_LABELS } from "../../_lib/notes";

/** Une réclamation et son historique — GET /reclamations-notes/:id (lien des notifications). */
export default function ReclamationPage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const { data: r, status, error, reload } = useResource<ReclamationNotesDetail>(
    `/reclamations-notes/${params.id}`,
    accessToken,
  );

  return (
    <div>
      <BackLink href="/etudiant/reclamations" label="Retour aux réclamations" />
      {status === "loading" && <LoadingState label="Chargement de la réclamation…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && r && (
        <div className="mt-3">
          <PageHeader
            title={r.coursTitre}
            description={`${r.coursCode} · ${SESSION_LABELS[r.session]} · ${r.anneeLibelle}`}
            action={<StatusBadge {...RECLAMATION_BADGES[r.statut]} />}
          />
          <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
            <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <DetailItem label="Porte sur">
                {r.noteVisee
                  ? `${EPREUVE_LABELS[r.noteVisee.epreuveType]} (${formatNote(r.noteVisee.note)})`
                  : "Toutes les notes du cours"}
              </DetailItem>
              <DetailItem label="Déposée le">{formatDateTime(r.deposeeLe)}</DetailItem>
              <div className="min-w-0 md:col-span-2">
                <DetailItem label="Votre motif">
                  <span className="whitespace-pre-line">{r.motif}</span>
                </DetailItem>
              </div>
              {r.motifDecision && (
                <div className="min-w-0 md:col-span-2">
                  <DetailItem label="Réponse de la section">
                    <span className="whitespace-pre-line">{r.motifDecision}</span>
                  </DetailItem>
                </div>
              )}
            </dl>
          </section>
          <section
            className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
            aria-labelledby="titre-historique"
          >
            <h2 id="titre-historique" className="text-base font-semibold text-navy">
              Historique
            </h2>
            <ol className="mt-3 space-y-3">
              {r.evenements.map((e, i) => (
                <li key={`${e.createdAt}-${i}`} className="border-l-2 border-navy/10 pl-3">
                  <p className="text-sm font-medium text-navy">{RECLAMATION_BADGES[e.statut].label}</p>
                  <p className="text-xs text-navy/60">{formatDateTime(e.createdAt)}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </div>
  );
}
