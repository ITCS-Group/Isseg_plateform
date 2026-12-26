"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { ImportParcoursupDetail } from "@/lib/types/imports-parcoursup";
import { ImportActions } from "../../_components/ImportActions";
import { LignesImport } from "../../_components/LignesImport";
import { DONNEES, IMPORT_BADGES, PAGE_IMPORTS, peutImporter } from "../../_lib/imports";

/** Contrôle d'un import — GET /imports-parcoursup/:id. La fiche reste affichée pendant une actualisation. */
function ImportParcoursupFiche({ id }: { id: string }) {
  const { accessToken, user } = useAuthStore();
  const importe = useResource<ImportParcoursupDetail>(`/imports-parcoursup/${id}`, accessToken);
  const dejaDepose = useSearchParams().get("deja") === "1";
  const [succes, setSucces] = useState("");
  const i = importe.data;
  const gere = peutImporter(user?.roles ?? []);

  return (
    <div>
      <BackLink href={PAGE_IMPORTS} label="Retour aux imports" />
      {!i && importe.status === "error" && <ErrorState message={importe.error} onRetry={importe.reload} />}
      {!i && importe.status !== "error" && <LoadingState label="Chargement de l'import…" />}
      {i && (
        <>
          <div className="mt-3 break-words">
            <PageHeader
              title={i.nomFichier}
              description={`Import Parcoursup, année ${i.annee}`}
              action={<StatusBadge {...IMPORT_BADGES[i.statut]} />}
            />
          </div>
          <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
          {importe.status === "error" && <ErrorState message={importe.error} onRetry={importe.reload} />}
          {dejaDepose && i.statut === "A_VALIDER" && (
            <p className="mt-4 rounded-xl bg-status-orange/10 p-3 text-sm text-navy">
              Ce fichier était déjà déposé : voici le contrôle fait le {formatDateTime(i.deposeLe)}. Pour le refaire,
              abandonnez cet import puis déposez de nouveau le fichier.
            </p>
          )}

          {gere && (
            <ImportActions
              importe={i}
              refreshing={importe.status === "loading"}
              onRefresh={importe.reload}
              onDone={(suivant, message = "") => {
                setSucces(message);
                importe.setData(suivant);
              }}
            />
          )}

          <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-infos">
            <h2 id="titre-infos" className="text-base font-semibold text-navy">
              Fichier
            </h2>
            <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <DetailItem label="Déposé le">{formatDateTime(i.deposeLe)}</DetailItem>
              {i.valideLe && <DetailItem label="Validé le">{formatDateTime(i.valideLe)}</DetailItem>}
              {i.termineLe && <DetailItem label="Terminé le">{formatDateTime(i.termineLe)}</DetailItem>}
              {i.abandonneLe && <DetailItem label="Abandonné le">{formatDateTime(i.abandonneLe)}</DetailItem>}
              {i.motifAbandon && <DetailItem label="Motif de l'abandon">{i.motifAbandon}</DetailItem>}
            </dl>
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium text-navy">Colonnes lues dans le fichier</summary>
              <dl className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {Object.entries(DONNEES).map(([cle, label]) => (
                  <DetailItem key={cle} label={label}>
                    {i.colonnesReconnues[cle] ? `Colonne « ${i.colonnesReconnues[cle]} »` : "Absente du fichier"}
                  </DetailItem>
                ))}
              </dl>
              {i.colonnesIgnorees.length > 0 && (
                <p className="mt-4 break-words text-sm text-navy/70">
                  Colonnes non reprises : {i.colonnesIgnorees.join(", ")}.
                </p>
              )}
            </details>
          </section>

          {/* Pendant la création, les sorts changent à chaque lot : la liste attend la fin. */}
          <LignesImport
            key={i.statut}
            importe={i}
            modifiable={gere && i.statut === "A_VALIDER"}
            onChange={() => {
              setSucces("Ligne écartée.");
              importe.reload();
            }}
          />
        </>
      )}
    </div>
  );
}

export default function ImportParcoursupPage({ params }: { params: { id: string } }) {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement de l'import…" />}>
      <ImportParcoursupFiche id={params.id} />
    </Suspense>
  );
}
