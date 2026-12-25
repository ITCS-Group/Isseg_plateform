"use client";

import { useAuthStore } from "@/lib/auth";
import type { DiplomeDetail } from "@/lib/types/documents-etudiant";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { BoutonPdf } from "../../_components/BoutonPdf";
import { Etapes } from "../../_components/Etapes";
import { ACTION_DIPLOME_LABELS, DIPLOME_BADGES, fichierValide } from "../../_lib/documents";

/** Un diplôme de l'étudiant et ses étapes — GET /diplomes/:id. */
export default function DiplomePage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const { data: d, status, error, reload } = useResource<DiplomeDetail>(`/diplomes/${params.id}`, accessToken);
  // L'API n'ouvre le PDF à l'étudiant qu'une fois le diplôme délivré.
  const fichierId = d?.statut === "DELIVRE" ? fichierValide(d.document) : null;
  const motifRefus = d?.motifRejet ?? d?.motifAnnulation;

  return (
    <div>
      <BackLink href="/etudiant/documents" label="Retour aux documents" />
      {status === "loading" && <LoadingState label="Chargement du diplôme…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && d && (
        <div className="mt-3">
          <PageHeader
            title={d.intitule}
            description={d.anneeLibelle}
            action={<StatusBadge {...DIPLOME_BADGES[d.statut]} />}
          />
          {motifRefus && (
            <div className="mt-4 rounded-2xl border border-status-red/30 bg-status-red/5 p-4 text-sm text-navy">
              <p className="font-medium">Motif</p>
              <p className="mt-1 whitespace-pre-line break-words">{motifRefus}</p>
            </div>
          )}
          <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
            <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <DetailItem label="Mention">{d.mention ?? "Sans mention"}</DetailItem>
              <DetailItem label="Numéro du diplôme">{d.document?.numero ?? "Pas encore attribué"}</DetailItem>
              {d.delivreLe && <DetailItem label="Délivré le">{formatDateTime(d.delivreLe)}</DetailItem>}
              {d.remisA && <DetailItem label="Remis à">{d.remisA}</DetailItem>}
            </dl>
            {fichierId && d.document && (
              <div className="mt-4">
                <BoutonPdf fichierId={fichierId} numero={d.document.numero} />
              </div>
            )}
          </section>
          <Etapes etapes={d.journal.map((j) => ({ label: ACTION_DIPLOME_LABELS[j.action], le: j.createdAt }))} />
        </div>
      )}
    </div>
  );
}
