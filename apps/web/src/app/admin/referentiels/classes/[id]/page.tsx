"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { ClasseResponseDto, CreateClasseBody } from "@/lib/types/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { ClasseForm } from "../../_components/ClasseForm";
import { DeleteSection } from "../../_components/DeleteSection";
import { FicheHeader } from "../../_components/FicheHeader";
import { REFERENTIELS_ROUTES, changedFields, formatDateTime } from "../../_lib/referentiels";
import { useEditableResource } from "../../_lib/useEditableResource";
import { useSubmit } from "../../_lib/useSubmit";

/**
 * Fiche d'une classe — GET /classes/:id, modification (PATCH, seuls les
 * champs changés sont envoyés) et suppression (DELETE, refusée par l'API
 * tant que des inscriptions, dossiers d'inscription ou cours y sont rattachés).
 */
export default function ClasseFichePage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const apiPath = `/classes/${params.id}`;
  const base = REFERENTIELS_ROUTES.classes;

  const { data: classe, status, error, reload, replace } = useEditableResource<ClasseResponseDto>(
    apiPath,
    accessToken,
  );
  const { submitting, error: submitError, run, reset } = useSubmit();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");

  async function handleSubmit(values: CreateClasseBody) {
    if (!classe) return;
    const body = changedFields<CreateClasseBody>(classe, values);
    if (Object.keys(body).length === 0) {
      setEditing(false);
      setNotice("Aucune modification à enregistrer.");
      return;
    }
    const updated = await run<ClasseResponseDto>(apiPath, "PATCH", body);
    if (updated) {
      replace(updated);
      setEditing(false);
      setNotice("Modifications enregistrées.");
    }
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux classes" />

      {status === "loading" && <LoadingState label="Chargement de la classe…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      {status === "ready" && classe && (
        <>
          <FicheHeader
            title={classe.libelle}
            subtitle={`Classe ${classe.codeClasse}`}
            badges={<StatusBadge label={`Niveau ${classe.niveau}`} className="bg-navy/5 text-navy" />}
            editing={editing}
            onEdit={() => {
              reset();
              setNotice("");
              setEditing(true);
            }}
          />

          {notice && <SuccessMessage>{notice}</SuccessMessage>}

          {editing ? (
            <ClasseForm
              key={classe.updatedAt}
              initial={classe}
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
                  <span className="font-mono">{classe.codeClasse}</span>
                </DetailItem>
                <DetailItem label="Libellé">{classe.libelle}</DetailItem>
                <DetailItem label="Niveau">{classe.niveau}</DetailItem>
                <DetailItem label="Filière">
                  <Link
                    href={`${REFERENTIELS_ROUTES.filieres}/${classe.filiereId}`}
                    className="underline decoration-navy/30 hover:decoration-navy"
                  >
                    {classe.filiere.code} — {classe.filiere.nom}
                  </Link>
                </DetailItem>
                <DetailItem label="Créée le">{formatDateTime(classe.createdAt)}</DetailItem>
                <DetailItem label="Mise à jour le">{formatDateTime(classe.updatedAt)}</DetailItem>
              </dl>
            </section>
          )}

          <DeleteSection
            apiPath={apiPath}
            redirectTo={base}
            subject={`la classe « ${classe.codeClasse} »`}
            warning="La suppression est refusée tant que des inscriptions, des dossiers d'inscription ou des cours sont rattachés à cette classe."
          />
        </>
      )}
    </div>
  );
}
