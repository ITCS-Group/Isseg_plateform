"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { FiliereResponseDto, UpdateFiliereBody } from "@/lib/types/referentiels";
import type { SectionAcademique } from "@/lib/types/sections";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { DetailItem, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { DeleteSection } from "../../_components/DeleteSection";
import { FicheHeader } from "../../_components/FicheHeader";
import { FiliereForm, type FiliereFormValues } from "../../_components/FiliereForm";
import { REFERENTIELS_ROUTES, changedFields, formatDateTime } from "../../_lib/referentiels";
import { useEditableResource } from "../../_lib/useEditableResource";
import { useSubmit } from "../../_lib/useSubmit";

/**
 * Fiche d'une filière — GET /filieres/:id, modification (PATCH, seuls les
 * champs changés sont envoyés ; `null` vide la description ou détache la
 * filière de son département ou de sa section) et suppression (DELETE, refusée par l'API tant
 * que des classes y sont rattachées).
 */
export default function FiliereFichePage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const apiPath = `/filieres/${params.id}`;
  const base = REFERENTIELS_ROUTES.filieres;

  const { data: filiere, status, error, reload, replace } = useEditableResource<FiliereResponseDto>(
    apiPath,
    accessToken,
  );
  const sectionId = filiere?.sectionId;
  const section = useResource<SectionAcademique>(`/sections/${sectionId}`, accessToken, !!sectionId);
  const { submitting, error: submitError, run, reset } = useSubmit();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");

  async function handleSubmit(values: FiliereFormValues) {
    if (!filiere) return;
    const next: UpdateFiliereBody = {
      code: values.code,
      nom: values.nom,
      description: values.description || null,
      departementId: values.departementId,
      sectionId: values.sectionId,
    };
    const body = changedFields<UpdateFiliereBody>(
      {
        code: filiere.code,
        nom: filiere.nom,
        description: filiere.description || null,
        departementId: filiere.departementId,
        sectionId: filiere.sectionId,
      },
      next,
    );
    if (Object.keys(body).length === 0) {
      setEditing(false);
      setNotice("Aucune modification à enregistrer.");
      return;
    }
    const updated = await run<FiliereResponseDto>(apiPath, "PATCH", body);
    if (updated) {
      replace(updated);
      setEditing(false);
      setNotice("Modifications enregistrées.");
    }
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux filières" />

      {status === "loading" && <LoadingState label="Chargement de la filière…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      {status === "ready" && filiere && (
        <>
          <FicheHeader
            title={filiere.nom}
            subtitle={`Filière ${filiere.code}`}
            editing={editing}
            onEdit={() => {
              reset();
              setNotice("");
              setEditing(true);
            }}
          />

          {notice && <SuccessMessage>{notice}</SuccessMessage>}

          {editing && sectionId && section.status !== "ready" ? (
            // Sans la section actuelle, enregistrer la détacherait.
            section.status === "error" ? (
              <ErrorState message={section.error} onRetry={section.reload} />
            ) : (
              <LoadingState label="Chargement de la section…" />
            )
          ) : editing ? (
            <FiliereForm
              key={filiere.updatedAt}
              initial={filiere}
              initialSection={sectionId ? section.data : null}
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
                  <span className="font-mono">{filiere.code}</span>
                </DetailItem>
                <DetailItem label="Nom">{filiere.nom}</DetailItem>
                <DetailItem label="Département">
                  {filiere.departementId && filiere.departement ? (
                    <Link
                      href={`${REFERENTIELS_ROUTES.departements}/${filiere.departementId}`}
                      className="underline decoration-navy/30 hover:decoration-navy"
                    >
                      {filiere.departement.code} — {filiere.departement.nom}
                    </Link>
                  ) : (
                    "Sans département"
                  )}
                </DetailItem>
                <DetailItem label="Section">
                  {sectionId ? (
                    <Link
                      href={`${REFERENTIELS_ROUTES.sections}/${sectionId}`}
                      className="underline decoration-navy/30 hover:decoration-navy"
                    >
                      {section.data?.id === sectionId ? section.data.libelle : "Voir la section"}
                    </Link>
                  ) : (
                    "Sans section"
                  )}
                </DetailItem>
                <div className="min-w-0 sm:col-span-2 xl:col-span-3">
                  <DetailItem label="Description">
                    <span className="whitespace-pre-line">{filiere.description || "—"}</span>
                  </DetailItem>
                </div>
                <DetailItem label="Créée le">{formatDateTime(filiere.createdAt)}</DetailItem>
                <DetailItem label="Mise à jour le">{formatDateTime(filiere.updatedAt)}</DetailItem>
              </dl>
            </section>
          )}

          <DeleteSection
            apiPath={apiPath}
            redirectTo={base}
            subject={`la filière « ${filiere.code} »`}
            warning="La suppression est refusée tant que des classes sont rattachées à cette filière."
          />
        </>
      )}
    </div>
  );
}
