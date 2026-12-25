"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { DiplomeInstruitDetail } from "@/lib/types/diplomes";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { BoutonPdf } from "@/app/etudiant/_components/BoutonPdf";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { ACTION_DIPLOME_LABELS, fichierValide } from "@/app/etudiant/_lib/documents";
import { SignatureDiplome } from "../../_components/SignatureDiplome";
import { DIPLOME_DIRECTION_BADGES, STATUT_A_SIGNER } from "../../_lib/diplomes";

/**
 * Relecture et signature d'un diplôme — GET /diplomes/:id. Le contenu affiché
 * est celui que l'API a figé, pas la fiche actuelle de l'étudiant. La fiche
 * reste affichée pendant une actualisation.
 */
export default function DiplomeDirectionPage({ params }: { params: { id: string } }) {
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
        <BackLink href="/direction/diplomes" label="Retour aux diplômes" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du diplôme…" />
        )}
      </div>
    );
  }

  const { donnees } = d;
  const fichierId = fichierValide(d.document);
  const motif = d.motifRejet ?? d.motifAnnulation;

  return (
    <div>
      <BackLink href="/direction/diplomes" label="Retour aux diplômes" />
      <div className="mt-3">
        <PageHeader
          title={`${donnees.etudiant.prenom} ${donnees.etudiant.nom}`}
          description={donnees.intitule}
          action={<StatusBadge {...DIPLOME_DIRECTION_BADGES[d.statut]} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {motif && (
        <div className="mt-4 rounded-2xl border border-status-red/30 bg-status-red/5 p-4 text-sm text-navy">
          <p className="font-medium">Motif</p>
          <p className="mt-1 whitespace-pre-line break-words">{motif}</p>
        </div>
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-contenu">
        <h2 id="titre-contenu" className="text-base font-semibold text-navy">
          Contenu du diplôme
        </h2>
        <p className="mt-1 text-sm text-navy/60">Tel qu&rsquo;il sera imprimé.</p>
        <dl className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
          <DetailItem label="Intitulé">{donnees.intitule}</DetailItem>
          <DetailItem label="Mention">{donnees.mention ?? "Sans mention"}</DetailItem>
          <DetailItem label="Titulaire">
            {donnees.etudiant.prenom} {donnees.etudiant.nom}
          </DetailItem>
          <DetailItem label="Date de naissance">{formatDate(donnees.etudiant.dateNaissance)}</DetailItem>
          <DetailItem label="Matricule ISSEG">{donnees.etudiant.matricule ?? "Non attribué"}</DetailItem>
          <DetailItem label="INE">{donnees.etudiant.ine ?? "Non renseigné"}</DetailItem>
          <DetailItem label="Filière">{donnees.filiere.nom}</DetailItem>
          <DetailItem label="Département">{donnees.departement}</DetailItem>
          <DetailItem label="Année universitaire">{donnees.anneeUniversitaire}</DetailItem>
          <DetailItem label="Numéro du diplôme">
            {d.document?.numero ?? "Attribué à votre signature"}
          </DetailItem>
        </dl>
        {fichierId && d.document && (
          <div className="mt-4">
            <BoutonPdf fichierId={fichierId} numero={d.document.numero} />
          </div>
        )}
      </section>

      {d.statut === STATUT_A_SIGNER && (
        <SignatureDiplome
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
