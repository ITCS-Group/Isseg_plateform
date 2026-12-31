"use client";

import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { LaboratoireDetail, LaboratoireSaisie } from "@/lib/types/laboratoires";
import { LaboratoireForm } from "../../_components/LaboratoireForm";
import { API_LABORATOIRES, pageLaboratoire } from "../../_lib/laboratoires";

/** Fiche, responsable et mise en service — PUT /laboratoires/:id. */
export default function ModifierLaboratoirePage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { accessToken } = useAuthStore();
  const { submitting, error, run } = useSubmit();
  const api = `${API_LABORATOIRES}/${encodeURIComponent(params.id)}`;
  const { data: l, status, error: erreurLecture, reload } = useResource<LaboratoireDetail>(api, accessToken);

  async function enregistrer(saisie: LaboratoireSaisie) {
    if (l && (await run(api, "PUT", { ...saisie, version: l.version }))) router.push(pageLaboratoire(params.id));
  }

  return (
    <div>
      <BackLink href={pageLaboratoire(params.id)} label="Retour au laboratoire" />
      {status === "loading" && <LoadingState label="Chargement du laboratoire…" />}
      {status === "error" && <ErrorState message={erreurLecture} onRetry={reload} />}
      {status === "ready" && l && (
        <>
          <div className="mt-3">
            <PageHeader title={`Modifier : ${l.libelle}`} description={`Code ${l.code}`} />
          </div>
          <LaboratoireForm
            initial={l}
            submitLabel="Enregistrer"
            submitting={submitting}
            error={error}
            onSubmit={enregistrer}
            onCancel={() => router.push(pageLaboratoire(params.id))}
          />
        </>
      )}
    </div>
  );
}
