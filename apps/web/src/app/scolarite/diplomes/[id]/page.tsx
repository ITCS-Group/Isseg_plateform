"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { DiplomeInstruitDetail } from "@/lib/types/diplomes";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { ACTION_DIPLOME_LABELS } from "@/app/etudiant/_lib/documents";
import { ContenuDiplome } from "../../_components/ContenuDiplome";
import { DiplomeActions } from "../../_components/DiplomeActions";
import { badgeDiplome } from "../../_lib/diplomes";

/**
 * Suivi d'un diplôme par la Scolarité — GET /diplomes/:id. La fiche reste
 * affichée pendant une actualisation.
 */
export default function DiplomeScolaritePage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const {
    data: d,
    status,
    error,
    reload,
    setData,
  } = useResource<DiplomeInstruitDetail>(`/diplomes/${encodeURIComponent(params.id)}`, accessToken);
  const [succes, setSucces] = useState("");

  if (!d) {
    return (
      <div>
        <BackLink href="/scolarite/diplomes" label="Retour aux diplômes" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du diplôme…" />
        )}
      </div>
    );
  }

  return (
    <div>
      <BackLink href="/scolarite/diplomes" label="Retour aux diplômes" />
      <div className="mt-3">
        <PageHeader
          title={`${d.donnees.etudiant.prenom} ${d.donnees.etudiant.nom}`}
          description={d.donnees.intitule}
          action={<StatusBadge {...badgeDiplome(d)} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      <ContenuDiplome diplome={d} sansNumero="Attribué à la signature de la direction" />

      <DiplomeActions
        diplome={d}
        refreshing={status === "loading"}
        onRefresh={() => {
          setSucces("");
          reload();
        }}
        onDone={(message, diplome) => {
          setSucces(message);
          setData(diplome);
        }}
      />

      <Etapes
        etapes={d.journal.map((j) => ({
          label: ACTION_DIPLOME_LABELS[j.action],
          le: j.createdAt,
          detail: j.motif,
        }))}
      />
    </div>
  );
}
