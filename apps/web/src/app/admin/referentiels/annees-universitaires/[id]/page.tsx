"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { AnneeUniversitaireResponseDto, CreateAnneeUniversitaireBody } from "@/lib/types/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { DetailItem, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { ActivateAnneeSection } from "../../_components/ActivateAnneeSection";
import { AnneeActiveBadge } from "../../_components/AnneeActiveBadge";
import { AnneeForm } from "../../_components/AnneeForm";
import { DeleteSection } from "../../_components/DeleteSection";
import { FicheHeader } from "../../_components/FicheHeader";
import {
  REFERENTIELS_ROUTES,
  changedFields,
  formatDate,
  formatDateTime,
  toDateInputValue,
} from "../../_lib/referentiels";
import { useEditableResource } from "../../_lib/useEditableResource";
import { useSubmit } from "../../_lib/useSubmit";

/**
 * Fiche d'une année universitaire — GET /annees-universitaires/:id,
 * modification du libellé et des dates (PATCH, jamais `estActive`),
 * activation (POST /:id/activer, avec confirmation) et suppression (DELETE,
 * impossible pour l'année active ou une année encore référencée).
 */
export default function AnneeFichePage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const apiPath = `/annees-universitaires/${params.id}`;
  const base = REFERENTIELS_ROUTES.annees;

  const { data: annee, status, error, reload, replace } = useEditableResource<AnneeUniversitaireResponseDto>(
    apiPath,
    accessToken,
  );
  const { submitting, error: submitError, run, reset } = useSubmit();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");

  async function handleSubmit(values: CreateAnneeUniversitaireBody) {
    if (!annee) return;
    const body = changedFields<CreateAnneeUniversitaireBody>(
      {
        libelle: annee.libelle,
        dateDebut: toDateInputValue(annee.dateDebut),
        dateFin: toDateInputValue(annee.dateFin),
      },
      values,
    );
    if (Object.keys(body).length === 0) {
      setEditing(false);
      setNotice("Aucune modification à enregistrer.");
      return;
    }
    const updated = await run<AnneeUniversitaireResponseDto>(apiPath, "PATCH", body);
    if (updated) {
      replace(updated);
      setEditing(false);
      setNotice("Modifications enregistrées.");
    }
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux années universitaires" />

      {status === "loading" && <LoadingState label="Chargement de l'année universitaire…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      {status === "ready" && annee && (
        <>
          <FicheHeader
            title={`Année universitaire ${annee.libelle}`}
            subtitle={`Du ${formatDate(annee.dateDebut)} au ${formatDate(annee.dateFin)}`}
            badges={<AnneeActiveBadge estActive={annee.estActive} />}
            editing={editing}
            onEdit={() => {
              reset();
              setNotice("");
              setEditing(true);
            }}
          />

          {notice && <SuccessMessage>{notice}</SuccessMessage>}

          {editing ? (
            <AnneeForm
              key={annee.updatedAt}
              initial={annee}
              submitLabel="Enregistrer les modifications"
              submitting={submitting}
              apiError={submitError}
              onSubmit={handleSubmit}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
              <h2 className="text-base font-semibold text-navy">Informations</h2>
              <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <DetailItem label="Libellé">{annee.libelle}</DetailItem>
                <DetailItem label="Date de début">{formatDate(annee.dateDebut)}</DetailItem>
                <DetailItem label="Date de fin">{formatDate(annee.dateFin)}</DetailItem>
                <DetailItem label="Créée le">{formatDateTime(annee.createdAt)}</DetailItem>
                <DetailItem label="Mise à jour le">{formatDateTime(annee.updatedAt)}</DetailItem>
              </dl>
            </section>
          )}

          <ActivateAnneeSection
            annee={annee}
            onActivated={(updated) => {
              replace(updated);
              setNotice(`L'année ${updated.libelle} est désormais l'année universitaire active.`);
            }}
          />

          <DeleteSection
            apiPath={apiPath}
            redirectTo={base}
            subject={`l'année universitaire « ${annee.libelle} »`}
            warning="La suppression est refusée tant que l'année porte des inscriptions, des frais de scolarité, des dossiers d'inscription ou des abandons."
            disabledReason={
              annee.estActive
                ? "L'année active ne peut pas être supprimée : activez d'abord une autre année."
                : undefined
            }
          />
        </>
      )}
    </div>
  );
}
