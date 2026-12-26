"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { EngagementDetail } from "@/lib/types/engagements";
import { PiecesJointes } from "@/components/PiecesJointes";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { ConstitutionEngagement } from "../../_components/ConstitutionEngagement";
import { DecisionEngagement } from "../../_components/DecisionEngagement";
import { LiquidationsEngagement } from "../../_components/LiquidationsEngagement";
import { PieceForm } from "../../_components/PieceForm";
import { PiecesExigees } from "../../_components/PiecesExigees";
import { RattachementPiece } from "../../_components/RattachementPiece";
import {
  badgeEngagement,
  DECISIONS,
  estAttendu,
  estModifiable,
  etapesEngagement,
  formatMontant,
  PAGE_ENGAGEMENTS,
  peutConstituer,
} from "../../_lib/engagements";
import { litLiquidations } from "../../_lib/liquidations";

/**
 * Dossier d'engagement — GET /engagements-depense/:id : contenu, pièces,
 * action attendue du compte, historique. La fiche reste affichée pendant une
 * actualisation.
 */
export default function EngagementPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const { data: d, status, error, reload, setData } = useResource<EngagementDetail>(
    `/engagements-depense/${encodeURIComponent(params.id)}`,
    accessToken,
  );
  const [succes, setSucces] = useState("");

  if (!d) {
    return (
      <div>
        <BackLink href={PAGE_ENGAGEMENTS} label="Retour aux engagements" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du dossier…" />
        )}
      </div>
    );
  }

  const roles = user?.roles ?? [];
  const modifiable = estModifiable(d.statut) && peutConstituer(roles);
  const refreshing = status === "loading";

  function actualiser() {
    setSucces("");
    reload();
  }

  /** Les transitions répondent sans l'historique : l'état est mis en place, puis la fiche relue. */
  function terminer(message: string, resultat: Partial<EngagementDetail>) {
    if (!d) return;
    setSucces(message);
    setData({ ...d, ...resultat });
    if (!resultat.historique) reload();
  }

  return (
    <div>
      <BackLink href={PAGE_ENGAGEMENTS} label="Retour aux engagements" />
      <div className="mt-3">
        <PageHeader
          title={d.objet}
          description={d.numero ? `Engagement ${d.numero}` : "Numéro attribué à la transmission"}
          action={<StatusBadge {...badgeEngagement(d.statut, roles)} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {d.statut === "REJETE" && d.motifRejet && (
        <div className="mt-4 rounded-2xl border border-status-red/30 bg-status-red/5 p-4 text-sm text-status-red">
          <p className="font-medium">Dossier rejeté</p>
          <p className="mt-1 whitespace-pre-line break-words">{d.motifRejet}</p>
        </div>
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Contenu du dossier">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DetailItem label="Montant">
            <span className="text-base font-semibold">{formatMontant(d.montant)}</span>
          </DetailItem>
          <DetailItem label="Bénéficiaire">{d.beneficiaire}</DetailItem>
          <DetailItem label="Type de dépense">{d.completude.typeDepense?.libelle ?? "Non précisé"}</DetailItem>
          <DetailItem label="Imputation budgétaire">{d.imputationBudgetaire ?? "Non précisée"}</DetailItem>
          {d.observations && (
            <div className="sm:col-span-2">
              <DetailItem label="Observations">
                <span className="whitespace-pre-line">{d.observations}</span>
              </DetailItem>
            </div>
          )}
        </dl>
      </section>

      <PiecesExigees completude={d.completude} />

      <PiecesJointes
        pieces={d.pieces}
        detail={(piece) => (
          // Remonté si le rattachement ou le type change : le choix en cours serait périmé.
          <RattachementPiece
            key={`${piece.pieceExigeeId}-${d.typeDepenseId}`}
            engagement={d}
            piece={piece}
            modifiable={modifiable}
            onDone={(suivant) => terminer("Pièce rattachée.", suivant)}
          />
        )}
      >
        {modifiable && (
          // Remonté après chaque ajout : le champ fichier repart vide.
          <PieceForm
            key={d.pieces.length}
            api={`/engagements-depense/${d.id}`}
            cible={{ entity: "EngagementDepense", entityId: d.id }}
            exigees={d.completude.piecesExigees}
            onDone={() => {
              setSucces("Pièce jointe.");
              reload();
            }}
          />
        )}
      </PiecesJointes>

      {modifiable && (
        <ConstitutionEngagement
          engagement={d}
          onDone={terminer}
          onRefresh={actualiser}
          refreshing={refreshing}
        />
      )}
      {user && DECISIONS[d.statut] && estAttendu(d.statut, roles) && (
        <DecisionEngagement
          engagement={d}
          userId={user.id}
          onDone={terminer}
          onRefresh={actualiser}
          refreshing={refreshing}
        />
      )}

      {d.statut === "PRIS_EN_CHARGE" && litLiquidations(roles) && (
        <LiquidationsEngagement engagement={d} roles={roles} />
      )}

      <Etapes etapes={etapesEngagement(d.historique)} />
    </div>
  );
}
