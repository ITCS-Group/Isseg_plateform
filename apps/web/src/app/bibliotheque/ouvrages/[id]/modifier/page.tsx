"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type {
  CreateOuvrageBody,
  OuvrageResponseDto,
  StatutOuvrage,
  UpdateOuvrageBody,
} from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "../../../_lib/permissions";
import { mutationErrorMessage, useResource } from "../../../_lib/useResource";
import { BackLink } from "../../../_components/BackLink";
import { ErrorState, LoadingState } from "../../../_components/FetchStates";
import { Forbidden } from "../../../_components/Forbidden";
import { OuvrageForm } from "../../../_components/OuvrageForm";
import { PageHeader } from "../../../_components/PageHeader";

/** Modification d'un ouvrage — PATCH /ouvrages/:id (rôles de gestion uniquement). */
export default function ModifierOuvragePage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const router = useRouter();
  const peutGerer = hasBibliothequeCapability(user?.roles ?? [], "ouvrages", "manage");

  const { data: ouvrage, status, error, reload } = useResource<OuvrageResponseDto>(
    `/ouvrages/${params.id}`,
    accessToken,
    peutGerer,
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const backHref = `/bibliotheque/ouvrages/${params.id}`;

  if (!peutGerer) {
    return <Forbidden backHref={backHref} backLabel="Retour à la fiche" />;
  }

  async function handleSubmit(values: CreateOuvrageBody, statut?: StatutOuvrage) {
    if (!accessToken) return;
    setSubmitting(true);
    setSubmitError("");
    const body: UpdateOuvrageBody = { ...values, ...(statut ? { statut } : {}) };
    try {
      await apiFetch<OuvrageResponseDto>(`/ouvrages/${params.id}`, {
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
        <PageHeader title="Modifier l'ouvrage" description={ouvrage?.titre} />
      </div>

      {status === "loading" && <LoadingState label="Chargement de l'ouvrage…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {submitError && <ErrorState message={submitError} />}
      {status === "ready" && ouvrage && (
        <OuvrageForm
          key={ouvrage.id}
          initial={ouvrage}
          submitLabel="Enregistrer les modifications"
          submitting={submitting}
          onSubmit={handleSubmit}
        />
      )}
    </div>
  );
}
