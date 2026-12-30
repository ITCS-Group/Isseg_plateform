"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { FilierePicker } from "@/app/admin/referentiels/_components/Pickers";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { Exigence } from "@/components/formulaire/Formulaire";
import { useAuthStore } from "@/lib/auth";
import type { CampagneAdmissionDetail, ContenuCampagne } from "@/lib/types/admission-master";
import type { AnneeUniversitaireResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { CampagneForm } from "../../_components/CampagneForm";
import { API_ADMISSIONS, PAGE_ADMISSIONS, pageCampagne } from "../../_lib/admission-master";

/** Ouverture d'une campagne — POST /admissions-master/campagnes. */
export default function NouvelleCampagnePage() {
  const router = useRouter();
  const { accessToken } = useAuthStore();
  const { submitting, error, run } = useSubmit();
  const [programme, setProgramme] = useState<PickerOption | null>(null);
  const [anneeId, setAnneeId] = useState("");
  const annees = usePaginatedFetch<AnneeUniversitaireResponseDto>("/annees-universitaires", {
    token: accessToken,
    enabled: !!accessToken,
  });

  async function creer(contenu: ContenuCampagne) {
    if (!programme) return;
    const campagne = await run<CampagneAdmissionDetail>(`${API_ADMISSIONS}/campagnes`, "POST", {
      filiereId: programme.id,
      anneeId,
      ...contenu,
    });
    if (campagne) router.push(pageCampagne(campagne.id));
  }

  return (
    <div>
      <BackLink href={PAGE_ADMISSIONS} label="Retour aux campagnes" />
      <div className="mt-3">
        <PageHeader
          title="Ouvrir une campagne"
          description="Les candidatures s'enregistrent dès l'ouverture, jusqu'à la date limite."
        />
      </div>
      <CampagneForm
        submitLabel="Ouvrir la campagne"
        submitting={submitting}
        error={error}
        onSubmit={creer}
        onCancel={() => router.push(PAGE_ADMISSIONS)}
      >
        <Field
          label="Programme de master"
          htmlFor="programme"
          hint="Les programmes sont les filières enregistrées par l'administrateur."
          required
          wide
        >
          <FilierePicker
            id="programme"
            value={programme}
            onChange={setProgramme}
            emptyLabel="Choisir un programme"
            disabled={submitting}
          />
          <Exigence pour="programme" manque={!programme} message="Choisissez le programme." />
        </Field>
        <Field label="Année universitaire" htmlFor="annee" required>
          <select
            id="annee"
            required
            value={anneeId}
            onChange={(e) => setAnneeId(e.target.value)}
            disabled={annees.status !== "ready" || submitting}
            className={INPUT_CLASS}
          >
            <option value="">{annees.status === "loading" ? "Chargement…" : "Choisir…"}</option>
            {annees.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.libelle}
                {a.estActive ? " (active)" : ""}
              </option>
            ))}
          </select>
        </Field>
        {annees.status === "error" && (
          <div className="col-span-full">
            <ErrorState message={annees.error} onRetry={annees.refetch} />
          </div>
        )}
      </CampagneForm>
    </div>
  );
}
