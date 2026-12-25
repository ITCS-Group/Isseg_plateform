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
import { ContenuDiplome } from "@/app/scolarite/_components/ContenuDiplome";
import { SignatureDiplome } from "./SignatureDiplome";
import type { Signataire } from "./signataire";

/**
 * Relecture et signature d'un diplôme — GET /diplomes/:id, commune aux deux
 * signataires. La fiche reste affichée pendant une actualisation.
 */
export function DiplomeSignataire({ signataire, id }: { signataire: Signataire; id: string }) {
  const { accessToken } = useAuthStore();
  const {
    data: d,
    status,
    error,
    reload,
    setData,
  } = useResource<DiplomeInstruitDetail>(`/diplomes/${encodeURIComponent(id)}`, accessToken);
  const [succes, setSucces] = useState("");

  if (!d) {
    return (
      <div>
        <BackLink href={signataire.base} label="Retour aux diplômes" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du diplôme…" />
        )}
      </div>
    );
  }

  const { donnees } = d;

  return (
    <div>
      <BackLink href={signataire.base} label="Retour aux diplômes" />
      <div className="mt-3">
        <PageHeader
          title={`${donnees.etudiant.prenom} ${donnees.etudiant.nom}`}
          description={donnees.intitule}
          action={<StatusBadge {...signataire.badges[d.statut]} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <ContenuDiplome diplome={d} sansNumero={signataire.sansNumero} litPdf={signataire.litPdf} />

      {d.statut === signataire.aSigner && (
        <SignatureDiplome
          diplome={d}
          signataire={signataire}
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
      )}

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
