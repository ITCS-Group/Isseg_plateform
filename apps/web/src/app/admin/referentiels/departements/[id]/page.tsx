"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { CreateDepartementBody, DepartementResponseDto } from "@/lib/types/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { DetailItem, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { DeleteSection } from "../../_components/DeleteSection";
import { DepartementForm } from "../../_components/DepartementForm";
import { DirecteurDepartement } from "../../_components/DirecteurDepartement";
import { FicheHeader } from "../../_components/FicheHeader";
import { REFERENTIELS_ROUTES, changedFields, formatDateTime } from "../../_lib/referentiels";
import { useEditableResource } from "../../_lib/useEditableResource";
import { useSubmit } from "../../_lib/useSubmit";

/**
 * Fiche d'un département — GET /departements/:id, modification (PATCH, seuls
 * les champs changés sont envoyés), désignation du directeur et suppression (DELETE, refusée par l'API
 * tant que des filières ou des personnels y sont rattachés).
 */
export default function DepartementFichePage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const apiPath = `/departements/${params.id}`;
  const base = REFERENTIELS_ROUTES.departements;

  const { data: departement, status, error, reload, replace } = useEditableResource<DepartementResponseDto>(
    apiPath,
    accessToken,
  );
  const { submitting, error: submitError, run, reset } = useSubmit();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");

  async function handleSubmit(values: CreateDepartementBody) {
    if (!departement) return;
    const body = changedFields<CreateDepartementBody>(departement, values);
    if (Object.keys(body).length === 0) {
      setEditing(false);
      setNotice("Aucune modification à enregistrer.");
      return;
    }
    const updated = await run<DepartementResponseDto>(apiPath, "PATCH", body);
    if (updated) {
      replace(updated);
      setEditing(false);
      setNotice("Modifications enregistrées.");
    }
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux départements" />

      {status === "loading" && <LoadingState label="Chargement du département…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      {status === "ready" && departement && (
        <>
          <FicheHeader
            title={departement.nom}
            subtitle={`Département ${departement.code}`}
            editing={editing}
            onEdit={() => {
              reset();
              setNotice("");
              setEditing(true);
            }}
          />

          {notice && <SuccessMessage>{notice}</SuccessMessage>}

          {editing ? (
            <DepartementForm
              key={departement.updatedAt}
              initial={departement}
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
                <DetailItem label="Code">
                  <span className="font-mono">{departement.code}</span>
                </DetailItem>
                <DetailItem label="Nom">{departement.nom}</DetailItem>
                <div className="min-w-0 sm:col-span-2 xl:col-span-3">
                  <DetailItem label="Description">
                    <span className="whitespace-pre-line">{departement.description}</span>
                  </DetailItem>
                </div>
                <DetailItem label="Créé le">{formatDateTime(departement.createdAt)}</DetailItem>
                <DetailItem label="Mis à jour le">{formatDateTime(departement.updatedAt)}</DetailItem>
              </dl>
            </section>
          )}

          {!editing && (
            <DirecteurDepartement
              departement={departement}
              onChange={(maj, message) => {
                replace(maj);
                setNotice(message);
              }}
            />
          )}

          <DeleteSection
            apiPath={apiPath}
            redirectTo={base}
            subject={`le département « ${departement.code} »`}
            warning="La suppression est refusée tant que des filières ou des personnels sont rattachés à ce département."
          />
        </>
      )}
    </div>
  );
}
