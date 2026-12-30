"use client";

import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { CampagneAdmissionDetail, ContenuCampagne } from "@/lib/types/admission-master";
import { CampagneForm } from "../../../_components/CampagneForm";
import { API_ADMISSIONS, pageCampagne } from "../../../_lib/admission-master";

/** Modification d'une campagne — PUT /admissions-master/campagnes/:id. */
export default function ModifierCampagnePage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { accessToken } = useAuthStore();
  const { submitting, error, run } = useSubmit();
  const api = `${API_ADMISSIONS}/campagnes/${encodeURIComponent(params.id)}`;
  const { data: c, status, error: erreurLecture, reload } = useResource<CampagneAdmissionDetail>(api, accessToken);

  async function enregistrer(contenu: ContenuCampagne) {
    if (!c) return;
    const suivante = await run<CampagneAdmissionDetail>(api, "PUT", { ...contenu, version: c.version });
    if (suivante) router.push(pageCampagne(params.id));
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
              title="Modifier la campagne"
              description={`${c.filiereNom}, ${c.anneeLibelle}. Une pièce déjà reçue d'un candidat ne se retire pas : rendez-la facultative.`}
            />
          </div>
          <CampagneForm
            initial={c}
            submitLabel="Enregistrer"
            submitting={submitting}
            error={error}
            onSubmit={enregistrer}
            onCancel={() => router.push(pageCampagne(params.id))}
          />
        </>
      )}
    </div>
  );
}
