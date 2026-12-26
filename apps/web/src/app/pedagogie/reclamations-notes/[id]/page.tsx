"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { ReclamationInstruiteDetail } from "@/lib/types/notes-etudiant";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { EPREUVE_LABELS, formatNote, SESSION_LABELS } from "@/app/etudiant/_lib/notes";
import { DecisionReclamation } from "../../_components/DecisionReclamation";
import { PAGE_LOTS } from "../../_lib/lots-notes";
import {
  badgeReclamation,
  ETAPE_RECLAMATION_LABELS,
  PAGE_RECLAMATIONS,
  ROLES_DECISION_RECLAMATIONS,
} from "../../_lib/reclamations";

/** Réclamation, son historique et la décision de la section — GET /reclamations-notes/:id. */
export default function ReclamationNotesPage({ params }: { params: { id: string } }) {
  const { user, accessToken } = useAuthStore();
  const {
    data: r,
    status,
    error,
    reload,
    setData,
  } = useResource<ReclamationInstruiteDetail>(`/reclamations-notes/${encodeURIComponent(params.id)}`, accessToken);
  const [succes, setSucces] = useState("");
  const retour = <BackLink href={PAGE_RECLAMATIONS} label="Retour aux réclamations" />;

  if (!r || !user) {
    return (
      <div>
        {retour}
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement de la réclamation…" />
        )}
      </div>
    );
  }

  const decide = ROLES_DECISION_RECLAMATIONS.some((role) => user.roles.includes(role));

  return (
    <div>
      {retour}
      <div className="mt-3">
        <PageHeader
          title={`Réclamation de ${r.etudiantPrenom} ${r.etudiantNom}`}
          description={`${r.matricule ?? "Sans matricule"}, ${r.classeLibelle}`}
          action={<StatusBadge {...badgeReclamation(r.statut, decide)} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-objet">
        <h2 id="titre-objet" className="text-base font-semibold text-navy">
          Objet
        </h2>
        <dl className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
          <DetailItem label="Cours">
            {r.coursTitre} ({r.coursCode})
          </DetailItem>
          <DetailItem label="Session">
            {r.anneeLibelle}, {SESSION_LABELS[r.session].toLowerCase()}
          </DetailItem>
          <DetailItem label="Note visée">
            {r.noteVisee
              ? `${EPREUVE_LABELS[r.noteVisee.epreuveType]} : ${formatNote(r.noteVisee.note)}`
              : "Toutes ses notes de ce cours"}
          </DetailItem>
        </dl>
        <h3 className="mt-4 text-sm font-semibold text-navy">Motif de l&rsquo;étudiant</h3>
        <p className="mt-1 whitespace-pre-line break-words text-sm text-navy">{r.motif}</p>
        <p className="mt-4 text-sm">
          <Link href={`${PAGE_LOTS}/${r.lotId}`} className="font-medium text-navy underline underline-offset-2">
            Voir les notes publiées de ce cours
          </Link>
        </p>
      </section>

      {r.statut === "DEPOSEE" &&
        (decide ? (
          <DecisionReclamation
            reclamation={r}
            refreshing={status === "loading"}
            onRefresh={() => {
              setSucces("");
              reload();
            }}
            onDone={(message, suivante) => {
              setSucces(message);
              setData(suivante);
            }}
          />
        ) : (
          <p className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy/70">
            Cette réclamation attend la décision du chef de section.
          </p>
        ))}
      {r.statut === "FONDEE" && (
        <p className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy/70">
          Les notes n&rsquo;ont pas encore changé : elles attendent une correction, demandée puis approuvée.
        </p>
      )}

      <Etapes
        etapes={r.evenements.map((e) => ({
          label: ETAPE_RECLAMATION_LABELS[e.statut],
          le: e.createdAt,
          // Seul le motif de la section : celui du dépôt est plus haut, celui de la correction est technique.
          detail: e.statut === "FONDEE" || e.statut === "NON_FONDEE" ? e.commentaire : null,
        }))}
      />
    </div>
  );
}
