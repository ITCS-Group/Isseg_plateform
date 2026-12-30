"use client";

import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { CampagneAdmissionDetail, CandidatureDetail, IdentiteCandidat } from "@/lib/types/admission-master";
import { CandidatForm } from "../../../_components/CandidatForm";
import { API_ADMISSIONS, pageCampagne, pageCandidature } from "../../../_lib/admission-master";

/** Enregistrement d'une candidature — POST /admissions-master/campagnes/:id/candidatures. */
export default function NouvelleCandidaturePage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { accessToken } = useAuthStore();
  const { submitting, error, run } = useSubmit();
  const api = `${API_ADMISSIONS}/campagnes/${encodeURIComponent(params.id)}`;
  const { data: c, status, error: erreurLecture, reload } = useResource<CampagneAdmissionDetail>(api, accessToken);

  async function creer(identite: IdentiteCandidat) {
    const candidature = await run<CandidatureDetail>(`${api}/candidatures`, "POST", identite);
    if (candidature) router.push(pageCandidature(candidature.id));
  }

  return (
    <div>
      <BackLink href={pageCampagne(params.id)} label="Retour à la campagne" />
      {status === "loading" && <LoadingState label="Chargement de la campagne…" />}
      {status === "error" && <ErrorState message={erreurLecture} onRetry={reload} />}
      {status === "ready" && c && (
        <>
          <div className="mt-3">
            <PageHeader
              title="Enregistrer une candidature"
              description={`${c.filiereNom}, ${c.anneeLibelle}. Les pièces se constatent ensuite, sur la fiche du candidat.`}
            />
          </div>
          <CandidatForm
            fraisDossier={c.fraisDossier}
            submitLabel="Enregistrer la candidature"
            submitting={submitting}
            error={error}
            onSubmit={creer}
            onCancel={() => router.push(pageCampagne(params.id))}
          />
        </>
      )}
    </div>
  );
}
