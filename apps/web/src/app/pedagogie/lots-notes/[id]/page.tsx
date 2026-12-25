"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { LotNotesDetail } from "@/lib/types/lots-notes";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { SESSION_LABELS } from "@/app/etudiant/_lib/notes";
import { DecisionLot } from "../../_components/DecisionLot";
import { NotesDuLot } from "../../_components/NotesDuLot";
import { PresentationDuLot } from "../../_components/PresentationDuLot";
import { attenduDe, badgeLot, libelleDecision, PAGE_LOTS, valide } from "../../_lib/lots-notes";

/**
 * Lot de notes et décision du validateur — GET /lots-notes/:id. C'est l'adresse
 * mise par l'API dans les notifications du circuit. La fiche reste affichée
 * pendant une actualisation.
 */
export default function LotNotesPage({ params }: { params: { id: string } }) {
  const { user, accessToken } = useAuthStore();
  const {
    data: lot,
    status,
    error,
    reload,
    setData,
  } = useResource<LotNotesDetail>(`/lots-notes/${encodeURIComponent(params.id)}`, accessToken);
  const [succes, setSucces] = useState("");

  if (!lot || !user) {
    return (
      <div>
        <BackLink href={PAGE_LOTS} label="Retour aux notes à valider" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement des notes…" />
        )}
      </div>
    );
  }

  const attendu = attenduDe(lot.etapeCourante);

  return (
    <div>
      <BackLink href={PAGE_LOTS} label="Retour aux notes à valider" />
      <div className="mt-3">
        <PageHeader
          title={lot.coursTitre}
          description={`${lot.coursCode}, ${lot.classeLibelle}, ${lot.anneeLibelle}, ${SESSION_LABELS[lot.session].toLowerCase()}`}
          action={<StatusBadge {...badgeLot(lot, user.roles)} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <NotesDuLot lot={lot} />
      <PresentationDuLot lot={lot} />

      {valide(user.roles, lot.etapeCourante) ? (
        <DecisionLot
          lot={lot}
          refreshing={status === "loading"}
          onRefresh={() => {
            setSucces("");
            reload();
          }}
          onDone={(message, suivant) => {
            setSucces(message);
            setData(suivant);
          }}
        />
      ) : (
        attendu && (
          <p className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy/70">
            Ces notes attendent {attendu}.
          </p>
        )
      )}

      {lot.decisions.length > 0 && (
        <Etapes
          etapes={lot.decisions.map((d) => ({
            label: libelleDecision(d.etape, d.decision),
            le: d.decidedAt,
            detail: [`Par ${d.approbateurPrenom} ${d.approbateurNom}`, d.motif].filter(Boolean).join("\n"),
          }))}
        />
      )}
    </div>
  );
}
