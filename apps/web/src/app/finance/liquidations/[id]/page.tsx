"use client";

import { useState } from "react";
import Link from "next/link";
import { formatDate, formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { useAuthStore } from "@/lib/auth";
import type { LiquidationDetail } from "@/lib/types/liquidations";
import { ActionsMandat } from "../../_components/ActionsMandat";
import { BonLiquidation } from "../../_components/BonLiquidation";
import { formatMontant, PAGE_ENGAGEMENTS } from "../../_lib/engagements";
import {
  API_LIQUIDATIONS,
  badgeMandat,
  estEnCours,
  etapesMandat,
  PAGE_LIQUIDATIONS,
  suitMandats,
} from "../../_lib/liquidations";

/** Bon de liquidation et son mandat — GET /liquidations-depense/:id. La fiche reste affichée pendant une actualisation. */
export default function LiquidationPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const { data: l, status, error, reload, setData } = useResource<LiquidationDetail>(
    `${API_LIQUIDATIONS}/${encodeURIComponent(params.id)}`,
    accessToken,
  );
  const [succes, setSucces] = useState("");
  const roles = user?.roles ?? [];

  if (!l) {
    return (
      <div>
        <BackLink href={PAGE_LIQUIDATIONS} label="Retour aux liquidations" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement de la liquidation…" />
        )}
      </div>
    );
  }

  return (
    <div>
      <BackLink href={PAGE_LIQUIDATIONS} label="Retour aux liquidations" />
      <div className="mt-3">
        <PageHeader
          title={`Liquidation ${l.numero}`}
          description={l.engagement.objet}
          action={<StatusBadge {...badgeMandat(l.mandat.statut, roles)} />}
        />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Contenu du bon">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DetailItem label="Montant liquidé">
            <span className="text-base font-semibold">{formatMontant(l.montant)}</span>
          </DetailItem>
          <DetailItem label="Bénéficiaire">{l.engagement.beneficiaire}</DetailItem>
          <DetailItem label="Engagement">
            <Link href={`${PAGE_ENGAGEMENTS}/${l.engagementId}`} className="underline underline-offset-2">
              {l.engagement.numero ?? "Voir le dossier"}
            </Link>
          </DetailItem>
          <DetailItem label="Établie le">{formatDate(l.createdAt)}</DetailItem>
          <DetailItem label="Total liquidé pour l'engagement">
            {formatMontant(l.situation.montantLiquide)} sur {formatMontant(l.situation.montantEngage)}
          </DetailItem>
          <DetailItem label="Reste à liquider">{formatMontant(l.situation.resteALiquider)}</DetailItem>
          {l.mandat.datePaiement && (
            <DetailItem label="Paiement enregistré le">{formatDateTime(l.mandat.datePaiement)}</DetailItem>
          )}
          {l.mandat.referencePaiement && (
            <DetailItem label="Référence du règlement">{l.mandat.referencePaiement}</DetailItem>
          )}
          {l.observations && (
            <div className="sm:col-span-2">
              <DetailItem label="Observations">
                <span className="whitespace-pre-line">{l.observations}</span>
              </DetailItem>
            </div>
          )}
        </dl>
      </section>

      {user && suitMandats(roles) && estEnCours(l.mandat.statut) && (
        <ActionsMandat
          liquidation={l}
          userId={user.id}
          refreshing={status === "loading"}
          onRefresh={() => {
            setSucces("");
            reload();
          }}
          onDone={(message, resultat) => {
            setSucces(message);
            // La réponse n'a ni historique ni situation : l'état est mis en place, puis la fiche relue.
            setData({ ...l, ...resultat });
            reload();
          }}
        />
      )}
      <BonLiquidation liquidation={l} />
      <Etapes etapes={etapesMandat(l.historique)} />
    </div>
  );
}
