"use client";

import { useState } from "react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { PiecesJointes } from "@/components/PiecesJointes";
import { useAuthStore } from "@/lib/auth";
import type { OrdreRecettesDetail } from "@/lib/types/recettes";
import { ActionsRecette } from "../../_components/ActionsRecette";
import { PieceForm } from "../../_components/PieceForm";
import { formatMontant } from "../../_lib/engagements";
import {
  API_RECETTES,
  badgeRecette,
  estOuvert,
  etapesRecette,
  ORIGINE_LABELS,
  PAGE_RECETTES,
  recouvreRecettes,
  saisitRecettes,
} from "../../_lib/recettes";

/** Ordre de recettes — GET /ordres-recettes/:id. La fiche reste affichée pendant une actualisation. */
export default function OrdreRecettesPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const { data: o, status, error, reload, setData } = useResource<OrdreRecettesDetail>(
    `${API_RECETTES}/${encodeURIComponent(params.id)}`,
    accessToken,
  );
  const [succes, setSucces] = useState("");

  if (!o) {
    return (
      <div>
        <BackLink href={PAGE_RECETTES} label="Retour aux ordres de recettes" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement de l'ordre…" />
        )}
      </div>
    );
  }

  const roles = user?.roles ?? [];
  const ouvert = estOuvert(o.statut);

  return (
    <div>
      <BackLink href={PAGE_RECETTES} label="Retour aux ordres de recettes" />
      <div className="mt-3">
        <PageHeader
          title={o.objet}
          description={o.numero ? `Ordre de recettes ${o.numero}` : "Numéro attribué à l'émission"}
          action={<StatusBadge {...badgeRecette(o.statut, roles)} />}
        />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Contenu de l'ordre">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DetailItem label="Montant">
            <span className="text-base font-semibold">{formatMontant(o.montant)}</span>
          </DetailItem>
          <DetailItem label="Exercice">{o.exercice}</DetailItem>
          <DetailItem label="Origine">{ORIGINE_LABELS[o.origine]}</DetailItem>
          <DetailItem label="Partie versante">{o.debiteur ?? "Non précisée"}</DetailItem>
          <DetailItem label="Imputation budgétaire">{o.imputationBudgetaire ?? "Non précisée"}</DetailItem>
          {o.dateRecouvrement && <DetailItem label="Fonds reçus le">{formatDate(o.dateRecouvrement)}</DetailItem>}
          {o.referenceRecouvrement && (
            <DetailItem label="Référence du versement">{o.referenceRecouvrement}</DetailItem>
          )}
          {o.observations && (
            <div className="sm:col-span-2">
              <DetailItem label="Observations">
                <span className="whitespace-pre-line">{o.observations}</span>
              </DetailItem>
            </div>
          )}
        </dl>
      </section>

      <PiecesJointes pieces={o.pieces}>
        {ouvert && (saisitRecettes(roles) || recouvreRecettes(roles)) && (
          // Remonté après chaque ajout : le champ fichier repart vide.
          <PieceForm
            key={o.pieces.length}
            api={`${API_RECETTES}/${o.id}`}
            cible={{ entity: "OrdreRecettes", entityId: o.id }}
            onDone={() => {
              setSucces("Pièce jointe.");
              reload();
            }}
          />
        )}
      </PiecesJointes>

      {user && ouvert && (
        <ActionsRecette
          ordre={o}
          userId={user.id}
          roles={roles}
          refreshing={status === "loading"}
          onRefresh={() => {
            setSucces("");
            reload();
          }}
          onDone={(message, resultat) => {
            setSucces(message);
            setData({ ...o, ...resultat });
            // Seule la modification renvoie l'historique : la fiche est relue après les autres actions.
            if (!resultat.historique) reload();
          }}
        />
      )}
      <Etapes etapes={etapesRecette(o.historique)} />
    </div>
  );
}
