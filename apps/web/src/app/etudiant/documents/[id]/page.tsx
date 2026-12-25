"use client";

import { useAuthStore } from "@/lib/auth";
import type { DemandeDocumentDetail } from "@/lib/types/documents-etudiant";
import { formatDate, formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { BoutonPdf } from "../../_components/BoutonPdf";
import { Etapes } from "../../_components/Etapes";
import { ACTION_DEMANDE_LABELS, badgeDemande, fichierValide } from "../../_lib/documents";

/** Une demande de document et ses étapes — GET /demandes-documents/:id (lien des notifications). */
export default function DemandeDocumentPage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const { data: d, status, error, reload } = useResource<DemandeDocumentDetail>(
    `/demandes-documents/${params.id}`,
    accessToken,
  );
  // L'API n'ouvre le PDF à l'étudiant qu'une fois le document délivré.
  const fichierId = d?.statut === "DELIVREE" ? fichierValide(d.document) : null;
  const motifRefus = d?.motifRejet ?? d?.motifAnnulation;

  return (
    <div>
      <BackLink href="/etudiant/documents" label="Retour aux documents" />
      {status === "loading" && <LoadingState label="Chargement de la demande…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && d && (
        <div className="mt-3">
          <PageHeader
            title={d.libelleType}
            description={d.anneeLibelle}
            action={<StatusBadge {...badgeDemande(d)} />}
          />
          {motifRefus && (
            <div className="mt-4 rounded-2xl border border-status-red/30 bg-status-red/5 p-4 text-sm text-navy">
              <p className="font-medium">Motif de la Scolarité</p>
              <p className="mt-1 whitespace-pre-line break-words">{motifRefus}</p>
            </div>
          )}
          <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
            <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <DetailItem label="Demandé le">{formatDateTime(d.createdAt)}</DetailItem>
              <DetailItem label="Numéro du document">{d.document?.numero ?? "Pas encore attribué"}</DetailItem>
              {d.motifDemande && <DetailItem label="Usage déclaré">{d.motifDemande}</DetailItem>}
              {d.paiementReference && (
                <DetailItem label="Reçu de paiement">
                  {d.paiementReference} du {formatDate(d.paiementDate)}
                </DetailItem>
              )}
              {d.delivreLe && <DetailItem label="Délivré le">{formatDateTime(d.delivreLe)}</DetailItem>}
              {d.remisA && <DetailItem label="Remis à">{d.remisA}</DetailItem>}
            </dl>
            {fichierId && d.document && (
              <div className="mt-4">
                <BoutonPdf fichierId={fichierId} numero={d.document.numero} />
              </div>
            )}
          </section>
          <Etapes etapes={d.journal.map((j) => ({ label: ACTION_DEMANDE_LABELS[j.action], le: j.createdAt }))} />
        </div>
      )}
    </div>
  );
}
