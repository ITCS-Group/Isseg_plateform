"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { DemandeScolariteDetail } from "@/lib/types/documents-scolarite";
import { formatDate, formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { formatGnf } from "@/app/bibliotheque/_lib/labels";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { BoutonPdf } from "@/app/etudiant/_components/BoutonPdf";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { ACTION_DEMANDE_LABELS, fichierValide } from "@/app/etudiant/_lib/documents";
import { DemandeActions } from "../../_components/DemandeActions";
import { ETAPE_BADGES, etapeDemande } from "../../_lib/documents";

/**
 * Instruction d'une demande de document — GET /demandes-documents/:id (lien
 * des notifications). La demande reste affichée pendant une actualisation.
 */
export default function DemandeScolaritePage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const { data: d, status, error, reload, setData } = useResource<DemandeScolariteDetail>(
    `/demandes-documents/${params.id}`,
    accessToken,
  );
  const [succes, setSucces] = useState("");

  if (!d) {
    return (
      <div>
        <BackLink href="/scolarite/documents" label="Retour aux demandes" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement de la demande…" />
        )}
      </div>
    );
  }

  const fichierId = fichierValide(d.document);
  const motifRefus = d.motifRejet ?? d.motifAnnulation;

  return (
    <div>
      <BackLink href="/scolarite/documents" label="Retour aux demandes" />
      <div className="mt-3">
        <PageHeader
          title={d.libelleType}
          description={`${d.etudiant.prenom} ${d.etudiant.nom}, ${d.anneeLibelle}`}
          action={<StatusBadge {...ETAPE_BADGES[etapeDemande(d)]} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {motifRefus && (
        <div className="mt-4 rounded-2xl border border-status-red/30 bg-status-red/5 p-4 text-sm text-navy">
          <p className="font-medium">Motif communiqué à l&rsquo;étudiant</p>
          <p className="mt-1 whitespace-pre-line break-words">{motifRefus}</p>
        </div>
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-demande">
        <h2 id="titre-demande" className="text-base font-semibold text-navy">
          Demande
        </h2>
        <dl className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
          <DetailItem label="Matricule ISSEG">{d.etudiant.matricule ?? "Non attribué"}</DetailItem>
          <DetailItem label={d.parEtudiant ? "Déposée par l'étudiant le" : "Enregistrée par la Scolarité le"}>
            {formatDateTime(d.createdAt)}
          </DetailItem>
          <DetailItem label="Numéro du document">
            {d.document?.numero ?? "Attribué à l'édition"}
            {d.document?.revoqueLe && `, révoqué le ${formatDate(d.document.revoqueLe)}`}
          </DetailItem>
          <DetailItem label="Paiement">
            {!d.payante
              ? "Document gratuit"
              : d.paiementReference
                ? `Reçu ${d.paiementReference} du ${formatDate(d.paiementDate)}${
                    d.paiementMontant === null ? "" : `, ${formatGnf(d.paiementMontant)}`
                  }`
                : "Reçu non constaté"}
          </DetailItem>
          {d.motifDemande && <DetailItem label="Usage déclaré">{d.motifDemande}</DetailItem>}
          {d.complement && <DetailItem label="Mention complémentaire">{d.complement}</DetailItem>}
          {d.remisA && (
            <DetailItem label="Remis à">
              {d.remisA}, le {formatDateTime(d.delivreLe)}
            </DetailItem>
          )}
        </dl>
        {fichierId && d.document && (
          <div className="mt-4">
            <BoutonPdf fichierId={fichierId} numero={d.document.numero} />
          </div>
        )}
      </section>

      <DemandeActions
        demande={d}
        refreshing={status === "loading"}
        onRefresh={() => {
          setSucces("");
          reload();
        }}
        onDone={(message, demande) => {
          setSucces(message);
          setData(demande);
        }}
      />

      <Etapes
        etapes={d.journal.map((j) => ({
          label: ACTION_DEMANDE_LABELS[j.action],
          le: j.createdAt,
          detail: j.motif,
        }))}
      />
    </div>
  );
}
