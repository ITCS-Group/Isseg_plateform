"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { DocumentAcademiqueResponseDto, UpdateDocumentAcademiqueBody } from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "../../../_lib/permissions";
import { mutationErrorMessage, useResource } from "../../../_lib/useResource";
import { BackLink } from "../../../_components/BackLink";
import { DocumentForm } from "../../../_components/DocumentForm";
import { ErrorState, LoadingState } from "../../../_components/FetchStates";
import { Forbidden } from "../../../_components/Forbidden";
import { PageHeader } from "../../../_components/PageHeader";

/** Modification d'un mémoire / d'une thèse — PATCH /documents-academiques/:id (ADMIN, RESPONSABLE_NUMERISATION). */
export default function ModifierDocumentPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const router = useRouter();
  const peutGerer = hasBibliothequeCapability(user?.roles ?? [], "documents", "manage");

  const { data: doc, status, error, reload } = useResource<DocumentAcademiqueResponseDto>(
    `/documents-academiques/${params.id}`,
    accessToken,
    peutGerer,
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const backHref = `/bibliotheque/documents/${params.id}`;

  if (!peutGerer) {
    return <Forbidden backHref={backHref} backLabel="Retour à la fiche" />;
  }

  async function handleUpdate(body: UpdateDocumentAcademiqueBody) {
    if (!accessToken) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      await apiFetch<DocumentAcademiqueResponseDto>(`/documents-academiques/${params.id}`, {
        method: "PATCH",
        token: accessToken,
        body,
      });
      router.push(backHref);
    } catch (e) {
      setSubmitError(mutationErrorMessage(e));
      setSubmitting(false);
    }
  }

  return (
    <div>
      <BackLink href={backHref} label="Retour à la fiche" />
      <div className="mt-4">
        <PageHeader
          title="Modifier le document"
          description="L'auteur, l'année, la filière, le niveau et le fichier PDF ne sont pas modifiables."
        />
      </div>

      {status === "loading" && <LoadingState label="Chargement du document…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {submitError && <ErrorState message={submitError} />}
      {status === "ready" && doc && (
        <DocumentForm
          key={doc.id}
          initial={doc}
          submitLabel="Enregistrer les modifications"
          submitting={submitting}
          onUpdate={handleUpdate}
        />
      )}
    </div>
  );
}
