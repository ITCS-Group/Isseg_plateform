"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { CreateOuvrageBody, OuvrageResponseDto } from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "../../_lib/permissions";
import { mutationErrorMessage } from "../../_lib/useResource";
import { BackLink } from "../../_components/BackLink";
import { ErrorState } from "../../_components/FetchStates";
import { Forbidden } from "../../_components/Forbidden";
import { OuvrageForm } from "../../_components/OuvrageForm";
import { PageHeader } from "../../_components/PageHeader";

/** Catalogage d'un nouvel ouvrage — POST /ouvrages (rôles de gestion uniquement). */
export default function NouvelOuvragePage() {
  const { accessToken, user } = useAuthStore();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!hasBibliothequeCapability(user?.roles ?? [], "ouvrages", "manage")) {
    return <Forbidden backHref="/bibliotheque/ouvrages" backLabel="Retour au catalogue" />;
  }

  async function handleSubmit(body: CreateOuvrageBody) {
    if (!accessToken) return;
    setSubmitting(true);
    setError("");
    try {
      const created = await apiFetch<OuvrageResponseDto>("/ouvrages", {
        method: "POST",
        token: accessToken,
        body,
      });
      router.push(`/bibliotheque/ouvrages/${created.id}`);
    } catch (e) {
      setError(mutationErrorMessage(e));
      setSubmitting(false);
    }
  }

  return (
    <div>
      <BackLink href="/bibliotheque/ouvrages" label="Retour au catalogue" />
      <div className="mt-4">
        <PageHeader title="Cataloguer un ouvrage" description="Les champs marqués d'un * sont obligatoires." />
      </div>
      {error && <ErrorState message={error} />}
      <OuvrageForm submitLabel="Cataloguer l'ouvrage" submitting={submitting} onSubmit={handleSubmit} />
    </div>
  );
}
