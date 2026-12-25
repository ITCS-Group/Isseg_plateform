"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { CongeScolariteDetail, InstanceCircuit } from "@/lib/types/conges-scolarite";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { PiecesConge } from "@/app/etudiant/_components/PiecesConge";
import { libelleMotif } from "@/app/etudiant/_lib/conges";
import { DecisionCircuitForm } from "@/app/scolarite/_components/DecisionCircuitForm";
import { DemandeConge } from "@/app/scolarite/_components/DemandeConge";
import { DECISION_LABELS, ETAPE_AVIS_SCOLARITE, etapesConge } from "@/app/scolarite/_lib/conges";
import { badgeCongeDirection, ETAPE_DECISION } from "../../_lib/conges";

/**
 * Décision de la direction sur un congé — GET /conges-academiques/:id et
 * GET /circuits/instances/:id. La fiche reste affichée pendant une actualisation.
 */
export default function CongeDirectionPage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const conge = useResource<CongeScolariteDetail>(
    `/conges-academiques/${encodeURIComponent(params.id)}`,
    accessToken,
  );
  const c = conge.data;
  const instanceId = c?.circuit?.instanceId;
  const circuit = useResource<InstanceCircuit>(`/circuits/instances/${instanceId}`, accessToken, !!instanceId);
  const [succes, setSucces] = useState("");

  if (!c) {
    return (
      <div>
        <BackLink href="/direction/conges" label="Retour aux congés" />
        {conge.status === "error" ? (
          <ErrorState message={conge.error} onRetry={conge.reload} />
        ) : (
          <LoadingState label="Chargement de la demande…" />
        )}
      </div>
    );
  }

  const instance = instanceId ? circuit.data : null;
  const avis = instance?.decisions.find((d) => d.etapeCode === ETAPE_AVIS_SCOLARITE);
  const aDecider = c.statut === "EN_INSTRUCTION" && c.circuit?.etapeEnCours === ETAPE_DECISION;

  function actualiser() {
    setSucces("");
    conge.reload();
    if (instanceId) circuit.reload();
  }

  return (
    <div>
      <BackLink href="/direction/conges" label="Retour aux congés" />
      <div className="mt-3">
        <PageHeader
          title={`Congé : ${libelleMotif(c.motif).toLowerCase()}`}
          description={`${c.etudiant.prenom} ${c.etudiant.nom}, ${c.etudiant.matricule ?? "sans matricule"}`}
          action={<StatusBadge {...badgeCongeDirection(c)} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {conge.status === "error" && <ErrorState message={conge.error} onRetry={conge.reload} />}
      {/* 404 : instruction réservée à ceux qui y prennent part. La demande suffit alors. */}
      {circuit.status === "error" && circuit.errorStatus !== 404 && (
        <ErrorState message={circuit.error} onRetry={circuit.reload} />
      )}

      <DemandeConge conge={c} />
      <PiecesConge pieces={c.pieces} />

      {aDecider && instance && (
        <section
          className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
          aria-labelledby="titre-decision"
        >
          <h2 id="titre-decision" className="text-base font-semibold text-navy">
            Votre décision
          </h2>
          {avis && (
            <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3 text-sm text-navy">
              <p className="font-medium">Avis de la Scolarité : {DECISION_LABELS[avis.decision].toLowerCase()}</p>
              {avis.commentaire && <p className="mt-1 whitespace-pre-line break-words">{avis.commentaire}</p>}
            </div>
          )}
          <DecisionCircuitForm
            instance={instance}
            label="Congé"
            choix={["ACCORDE", "REFUSE"]}
            hint="lu par l'étudiant et la Scolarité. La décision est définitive."
            submitLabel="Enregistrer la décision"
            onDone={(suivante) => {
              setSucces("Décision enregistrée. L'étudiant est prévenu.");
              circuit.setData(suivante);
              conge.reload();
            }}
            onRefresh={actualiser}
            refreshing={conge.status === "loading" || circuit.status === "loading"}
          />
        </section>
      )}

      <Etapes etapes={etapesConge(c, instance)} />
    </div>
  );
}
