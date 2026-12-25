"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { CongeScolariteDetail, InstanceCircuit } from "@/lib/types/conges-scolarite";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { PiecesConge } from "@/app/etudiant/_components/PiecesConge";
import { libelleMotif, periodeConge } from "@/app/etudiant/_lib/conges";
import { CongeActions } from "../../_components/CongeActions";
import { PieceCongeForm } from "../../_components/PieceCongeForm";
import { badgeConge, DECISION_LABELS, ETAPE_AVIS_SCOLARITE, peutSaisirConges } from "../../_lib/conges";

function etapes(c: CongeScolariteDetail, instance: InstanceCircuit | null) {
  const avis = instance?.decisions.find((d) => d.etapeCode === ETAPE_AVIS_SCOLARITE);
  return [
    { label: "Brouillon créé", le: c.createdAt },
    ...(c.soumisLe ? [{ label: "Demande soumise", le: c.soumisLe }] : []),
    ...(avis
      ? [
          {
            label: `Avis de la Scolarité : ${DECISION_LABELS[avis.decision].toLowerCase()}`,
            le: avis.createdAt,
            detail: avis.commentaire,
          },
        ]
      : []),
    ...(c.decideLe
      ? [
          {
            label: c.statut === "ACCORDE" ? "Congé accordé" : "Congé refusé",
            le: c.decideLe,
            detail: c.commentaireDecision,
          },
        ]
      : []),
    ...(c.annuleLe ? [{ label: "Demande annulée", le: c.annuleLe, detail: c.motifAnnulation }] : []),
  ];
}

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

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-demande">
        <h2 id="titre-demande" className="text-base font-semibold text-navy">
          Demande
        </h2>
        <dl className="mt-3 grid grid-cols-1 gap-4">
          <DetailItem label="Période">{periodeConge(c)}</DetailItem>
          <DetailItem label="Exposé">
            <span className="whitespace-pre-line">{c.justification}</span>
          </DetailItem>
          {c.circuit?.etapeEnCours && c.circuit.echeance && (
            <DetailItem label="Réponse attendue avant le">{formatDate(c.circuit.echeance)}</DetailItem>
          )}
        </dl>
      </section>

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

      <Etapes etapes={etapes(c, instance)} />
    </div>
  );
}
