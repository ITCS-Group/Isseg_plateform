"use client";

import { useState } from "react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { formatMontant } from "@/app/finance/_lib/engagements";
import { useAuthStore } from "@/lib/auth";
import type { MarcheDetail } from "@/lib/types/marches";
import { ActionsMarche } from "../_components/ActionsMarche";
import { API_MARCHES, etapesMarche, formatEcheance, PAGE_MARCHES } from "../_lib/marches";
import { badgeMarche, gereMarches } from "../_lib/plans";

/** Marché et ses étapes — GET /marches/:id ; adresse aussi mise par l'API dans les alertes de délai. */
export default function MarchePage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const { data: m, status, error, reload, setData } = useResource<MarcheDetail>(
    `${API_MARCHES}/${encodeURIComponent(params.id)}`,
    accessToken,
  );
  const [succes, setSucces] = useState("");

  if (!m) {
    return (
      <div>
        <BackLink href={PAGE_MARCHES} label="Retour aux marchés" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du marché…" />
        )}
      </div>
    );
  }

  return (
    <div>
      <BackLink href={PAGE_MARCHES} label="Retour aux marchés" />
      <div className="mt-3">
        <PageHeader
          title={m.objet}
          description={m.reference ? `Marché ${m.reference}` : "Sans référence officielle"}
          action={<StatusBadge {...badgeMarche(m.statut)} />}
        />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {m.echeanceEtape && (
        <p
          className={`mt-4 rounded-xl p-3 text-sm ${m.enRetard ? "bg-status-red/10 text-status-red" : "bg-navy/5 text-navy"}`}
        >
          {m.enRetard
            ? `Étape en retard de ${m.joursRetard} jour(s) : elle devait finir le ${formatEcheance(m.echeanceEtape)}.`
            : `Étape à finir le ${formatEcheance(m.echeanceEtape)}.`}
        </p>
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Contenu du marché">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DetailItem label="Montant estimé">{formatMontant(m.ligne.montantEstime)}</DetailItem>
          <DetailItem label="Montant attribué">
            {m.montantAttribue ? <span className="font-semibold">{formatMontant(m.montantAttribue)}</span> : "Pas encore"}
          </DetailItem>
          <DetailItem label="Attributaire">{m.titulaire ?? "Pas encore"}</DetailItem>
          <DetailItem label="Plan de passation">
            Exercice {m.ligne.exercice}, ligne {m.ligne.numeroLigne}
          </DetailItem>
          <DetailItem label="Type de marché">{m.ligne.typeMarche}</DetailItem>
          <DetailItem label="Mode de passation">{m.ligne.modePassation}</DetailItem>
          {m.dateAttribution && <DetailItem label="Attribué le">{formatDate(m.dateAttribution)}</DetailItem>}
          {m.dateReception && <DetailItem label="Réceptionné le">{formatDate(m.dateReception)}</DetailItem>}
          {m.liquidations.length > 0 && (
            <DetailItem label="Liquidations">
              {m.liquidations.map((l) => (
                <span key={l.id} className="block">
                  {l.numero} : {formatMontant(l.montant)}
                </span>
              ))}
            </DetailItem>
          )}
        </dl>
      </section>

      {gereMarches(user?.roles ?? []) && (
        <ActionsMarche
          marche={m}
          refreshing={status === "loading"}
          onRefresh={() => {
            setSucces("");
            reload();
          }}
          onDone={(message, resultat) => {
            setSucces(message);
            // La réponse n'a pas l'historique : l'état est mis en place, puis la fiche relue.
            setData({ ...m, ...resultat });
            reload();
          }}
        />
      )}
      <Etapes etapes={etapesMarche(m.historique)} />
    </div>
  );
}
