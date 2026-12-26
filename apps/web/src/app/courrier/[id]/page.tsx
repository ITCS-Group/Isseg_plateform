"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { CourrierDetail } from "@/lib/types/courriers";
import { PiecesJointes } from "@/components/PiecesJointes";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, LinkButton, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { CourrierActions } from "../_components/CourrierActions";
import { BADGE_ANNULE } from "../_components/CourriersTable";
import { DiffusionsActe } from "../_components/DiffusionsActe";
import { ScanForm } from "../_components/ScanForm";
import { etapesCourrier, libelleRubrique, PAGE_COURRIER, peutEnregistrer, REGISTRES } from "../_lib/courriers";

/** Fiche d'un courrier — GET /courriers/:id. Reste affichée pendant une actualisation. */
export default function CourrierPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const { data: c, status, error, reload, setData } = useResource<CourrierDetail>(
    `/courriers/${encodeURIComponent(params.id)}`,
    accessToken,
  );
  const [succes, setSucces] = useState("");

  if (!c) {
    return (
      <div>
        <BackLink href={PAGE_COURRIER} label="Retour aux registres" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du courrier…" />
        )}
      </div>
    );
  }

  const { piece, correspondant } = REGISTRES[c.registre];
  const ecriture = peutEnregistrer(user?.roles ?? []);
  const modifiable = ecriture && c.statut === "ENREGISTRE";

  return (
    <div>
      <BackLink href={`${PAGE_COURRIER}?registre=${c.registre}`} label="Retour au registre" />
      <div className="mt-3">
        <PageHeader
          title={c.numero}
          description={piece}
          action={
            c.statut === "ANNULE" ? (
              <StatusBadge {...BADGE_ANNULE} />
            ) : (
              ecriture && (
                <LinkButton href={`${PAGE_COURRIER}/nouveau?registre=${c.registre}`}>
                  Enregistrer un autre courrier
                </LinkButton>
              )
            )
          }
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Contenu du courrier">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <DetailItem label="Objet">
              <span className="whitespace-pre-line">{c.objet}</span>
            </DetailItem>
          </div>
          {correspondant && <DetailItem label={correspondant}>{c.correspondant}</DetailItem>}
          <DetailItem label="Rubrique">{libelleRubrique(c.rubrique)}</DetailItem>
          {c.registre === "ARRIVEE" && (
            <DetailItem label="Numéro d'origine">{c.numeroOrigine ?? "Non précisé"}</DetailItem>
          )}
          <DetailItem label="Date portée par le document">
            {c.dateCourrier ? formatDate(c.dateCourrier) : "Non précisée"}
          </DetailItem>
          {c.observations && (
            <div className="sm:col-span-2">
              <DetailItem label="Observations">
                <span className="whitespace-pre-line">{c.observations}</span>
              </DetailItem>
            </div>
          )}
        </dl>
      </section>

      <PiecesJointes pieces={c.pieces} titre="Scans" aucune="Aucun scan joint.">
        {modifiable && (
          // Remonté après chaque ajout : le champ fichier repart vide.
          <ScanForm
            key={c.pieces.length}
            courrierId={c.id}
            onDone={(ajoutee) => {
              setSucces("Scan joint.");
              setData({ ...c, pieces: [...c.pieces, ajoutee] });
            }}
          />
        )}
      </PiecesJointes>

      {c.registre === "ACTE" && <DiffusionsActe acte={c} modifiable={modifiable} />}

      {modifiable && (
        <CourrierActions
          courrier={c}
          onDone={(message, resultat) => {
            setSucces(message);
            setData({ ...c, ...resultat });
          }}
          onRefresh={() => {
            setSucces("");
            reload();
          }}
          refreshing={status === "loading"}
        />
      )}

      <Etapes etapes={etapesCourrier(c)} />
    </div>
  );
}
