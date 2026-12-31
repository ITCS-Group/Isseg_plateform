"use client";

import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { SessionCertifianteDetail, SessionSaisie } from "@/lib/types/certifications";
import { SessionForm } from "../../../_components/SessionForm";
import { API_CERTIFICATIONS, pageSession } from "../../../_lib/certifications";

/** Modification d'une session — PUT /certifications/sessions/:id. */
export default function ModifierSessionPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { accessToken } = useAuthStore();
  const { submitting, error, run } = useSubmit();
  const api = `${API_CERTIFICATIONS}/sessions/${encodeURIComponent(params.id)}`;
  const { data: s, status, error: erreurLecture, reload } = useResource<SessionCertifianteDetail>(api, accessToken);

  async function enregistrer(saisie: SessionSaisie) {
    if (s && (await run(api, "PUT", { ...saisie, version: s.version }))) router.push(pageSession(params.id));
  }

  return (
    <div>
      <BackLink href={pageSession(params.id)} label="Retour à la session" />
      {status === "loading" && <LoadingState label="Chargement de la session…" />}
      {status === "error" && <ErrorState message={erreurLecture} onRetry={reload} />}
      {status === "ready" && s && (
        <>
          <div className="mt-3">
            <PageHeader
              title="Modifier la session"
              description="Un certificat déjà demandé garde l'intitulé et les dates qu'il porte."
            />
          </div>
          <SessionForm
            initial={s}
            submitLabel="Enregistrer"
            submitting={submitting}
            error={error}
            onSubmit={enregistrer}
            onCancel={() => router.push(pageSession(params.id))}
          />
        </>
      )}
    </div>
  );
}
