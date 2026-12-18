"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { CreateDocumentAcademiqueBody, DocumentAcademiqueResponseDto } from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "../../_lib/permissions";
import { mutationErrorMessage } from "../../_lib/useResource";
import { BackLink } from "../../_components/BackLink";
import { DocumentForm } from "../../_components/DocumentForm";
import { ErrorState } from "../../_components/FetchStates";
import { Forbidden } from "../../_components/Forbidden";
import { PageHeader } from "../../_components/PageHeader";

/** Catalogage d'un mémoire / d'une thèse — POST /documents-academiques (ADMIN, RESPONSABLE_NUMERISATION). */
export default function NouveauDocumentPage() {
  const { accessToken, user } = useAuthStore();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!hasBibliothequeCapability(user?.roles ?? [], "documents", "manage")) {
    return <Forbidden backHref="/bibliotheque/documents" backLabel="Retour aux mémoires et thèses" />;
  }

  async function handleCreate(body: CreateDocumentAcademiqueBody) {
    if (!accessToken) return;
    setSubmitting(true);
    setError("");
    try {
      const created = await apiFetch<DocumentAcademiqueResponseDto>("/documents-academiques", {
        method: "POST",
        token: accessToken,
        body,
      });
      router.push(`/bibliotheque/documents/${created.id}`);
    } catch (e) {
      setError(mutationErrorMessage(e));
      setSubmitting(false);
    }
  }

  return (
    <div>
      <BackLink href="/bibliotheque/documents" label="Retour aux mémoires et thèses" />
      <div className="mt-4">
        <PageHeader
          title="Cataloguer un mémoire ou une thèse"
          description="Les champs marqués d'un * sont obligatoires."
        />
      </div>
      {error && <ErrorState message={error} />}
      <DocumentForm submitLabel="Cataloguer le document" submitting={submitting} onCreate={handleCreate} />
    </div>
  );
}
