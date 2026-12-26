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
import { PieceTypeeForm } from "@/components/PieceTypeeForm";
import { useAuthStore } from "@/lib/auth";
import type { DemandeTravauxDetail } from "@/lib/types/travaux";
import { ActionsTravaux } from "../_components/ActionsTravaux";
import { DevisListe } from "../_components/DevisListe";
import {
  API_TRAVAUX,
  BADGE_URGENT,
  badgeTravaux,
  CORPS_METIER_LABELS,
  estFinie,
  etapesTravaux,
  lieuTravaux,
  litTravaux,
  PAGE_TRAVAUX,
  traiteTravaux,
  TYPE_PIECE_LABELS,
  TYPES_PIECE,
} from "../_lib/travaux";

/** Demande de travaux — GET /demandes-travaux/:id ; adresse aussi mise par l'API dans les notifications. */
export default function DemandeTravauxPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const {
    data: d,
    status,
    error,
    reload,
    setData,
  } = useResource<DemandeTravauxDetail>(`${API_TRAVAUX}/${encodeURIComponent(params.id)}`, accessToken);
  const [succes, setSucces] = useState("");
  const roles = user?.roles ?? [];

  if (!d || !user) {
    return (
      <div>
        <BackLink href={PAGE_TRAVAUX} label="Retour aux demandes" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement de la demande…" />
        )}
      </div>
    );
  }

  const traite = traiteTravaux(roles);
  const signalant = d.signaleParId === user.id;
  const joint = !estFinie(d.statut) && (traite || signalant);

  return (
    <div>
      <BackLink href={PAGE_TRAVAUX} label="Retour aux demandes" />
      <div className="mt-3">
        <PageHeader
          title={lieuTravaux(d)}
          description={`Signalée le ${formatDate(d.createdAt)}${signalant ? " par vous" : ""}`}
          action={
            <span className="flex flex-wrap gap-2">
              {d.urgent && <StatusBadge {...BADGE_URGENT} />}
              <StatusBadge {...badgeTravaux(d.statut)} />
            </span>
          }
        />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {d.motifAnnulation && (
        <p className="mt-4 whitespace-pre-line break-words rounded-xl bg-navy/5 p-3 text-sm text-navy">
          Demande annulée : {d.motifAnnulation}
        </p>
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Problème signalé">
        <p className="whitespace-pre-line break-words text-sm text-navy">{d.description}</p>
        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DetailItem label="Corps de métier">{CORPS_METIER_LABELS[d.corpsMetier]}</DetailItem>
          {d.signalantExterne && <DetailItem label="Signalé pour">{d.signalantExterne}</DetailItem>}
        </dl>
      </section>

      <ActionsTravaux
        demande={d}
        userId={user.id}
        roles={roles}
        refreshing={status === "loading"}
        onRefresh={() => {
          setSucces("");
          reload();
        }}
        onDone={(message, resultat) => {
          setSucces(message);
          // La plupart des réponses n'ont ni devis ni pièces : l'état est mis en place, puis la fiche relue.
          setData({ ...d, ...resultat });
          reload();
        }}
      />
      <DevisListe devis={d.devis} />
      <PiecesJointes
        pieces={d.pieces}
        titre={litTravaux(roles) ? "Pièces" : "Photos"}
        aucune={litTravaux(roles) ? "Aucune pièce jointe." : "Aucune photo."}
        detail={(p) => <p className="text-xs text-navy/60">{TYPE_PIECE_LABELS[p.type]}</p>}
      >
        {joint && (
          <PieceTypeeForm
            // Formulaire vidé après chaque ajout.
            key={d.pieces.length}
            api={`${API_TRAVAUX}/${d.id}`}
            cible={{ entity: "DemandeTravaux", entityId: d.id }}
            types={TYPES_PIECE.filter((t) => traite || t.type === "PHOTO")}
            {...(traite
              ? {}
              : {
                  label: "Ajouter une photo",
                  hint: "Une photo ajoutée ne se retire pas.",
                  accept: "image/jpeg,image/png",
                })}
            onDone={() => {
              setSucces("Pièce jointe.");
              reload();
            }}
          />
        )}
      </PiecesJointes>
      <Etapes etapes={etapesTravaux(d)} />
    </div>
  );
}
