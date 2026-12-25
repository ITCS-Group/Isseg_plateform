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
import { CongeActions } from "../../_components/CongeActions";
import { DemandeConge } from "../../_components/DemandeConge";
import { PieceCongeForm } from "../../_components/PieceCongeForm";
import { badgeConge, etapesConge, peutSaisirConges } from "../../_lib/conges";

/**
 * Traitement d'une demande de congé — GET /conges-academiques/:id (lien des
 * notifications), et son instruction — GET /circuits/instances/:id. La fiche
 * reste affichée pendant une actualisation.
 */
export default function CongeScolaritePage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const conge = useResource<CongeScolariteDetail>(`/conges-academiques/${params.id}`, accessToken);
  const c = conge.data;
  const instanceId = c?.circuit?.instanceId;
  const circuit = useResource<InstanceCircuit>(`/circuits/instances/${instanceId}`, accessToken, !!instanceId);
  const [succes, setSucces] = useState("");

  if (!c) {
    return (
      <div>
        <BackLink href="/scolarite/conges" label="Retour aux congés" />
        {conge.status === "error" ? (
          <ErrorState message={conge.error} onRetry={conge.reload} />
        ) : (
          <LoadingState label="Chargement de la demande…" />
        )}
      </div>
    );
  }

  const instance = instanceId ? circuit.data : null;
  const saisie = peutSaisirConges(user?.roles ?? []);
  const enCours = c.statut === "BROUILLON" || c.statut === "EN_INSTRUCTION";

  function actualiser() {
    setSucces("");
    conge.reload();
    if (instanceId) circuit.reload();
  }

  return (
    <div>
      <BackLink href="/scolarite/conges" label="Retour aux congés" />
      <div className="mt-3">
        <PageHeader
          title={`Congé : ${libelleMotif(c.motif).toLowerCase()}`}
          description={`${c.etudiant.prenom} ${c.etudiant.nom}, ${c.etudiant.matricule ?? "sans matricule"}`}
          action={<StatusBadge {...badgeConge(c)} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {conge.status === "error" && <ErrorState message={conge.error} onRetry={conge.reload} />}
      {/* 404 : instruction close, réservée à ceux qui y ont pris part. La demande suffit alors. */}
      {circuit.status === "error" && circuit.errorStatus !== 404 && (
        <ErrorState message={circuit.error} onRetry={circuit.reload} />
      )}

      <DemandeConge conge={c} />

      <PiecesConge pieces={c.pieces}>
        {saisie && enCours && (
          // Remonté après chaque ajout : le champ fichier repart vide.
          <PieceCongeForm
            key={c.pieces.length}
            congeId={c.id}
            onDone={(piece) => {
              setSucces("Justificatif joint.");
              conge.setData({ ...c, pieces: [...c.pieces, piece] });
            }}
          />
        )}
      </PiecesConge>

      {saisie && user && (
        <CongeActions
          conge={c}
          instance={instance}
          userId={user.id}
          refreshing={conge.status === "loading" || (!!instanceId && circuit.status === "loading")}
          onRefresh={actualiser}
          onDone={(message, suivant) => {
            setSucces(message);
            conge.setData(suivant);
            if (instanceId) circuit.reload();
          }}
          onAvis={(suivante) => {
            setSucces("Avis transmis à la direction.");
            circuit.setData(suivante);
            conge.reload();
          }}
        />
      )}

      <Etapes etapes={etapesConge(c, instance)} />
    </div>
  );
}
