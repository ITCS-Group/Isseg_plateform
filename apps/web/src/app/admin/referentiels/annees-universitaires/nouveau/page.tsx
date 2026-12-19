"use client";

import { useRouter } from "next/navigation";
import type { AnneeUniversitaireResponseDto, CreateAnneeUniversitaireBody } from "@/lib/types/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { AnneeForm } from "../../_components/AnneeForm";
import { REFERENTIELS_ROUTES } from "../../_lib/referentiels";
import { useSubmit } from "../../_lib/useSubmit";

/** Création d'une année universitaire — POST /annees-universitaires (ADMIN), toujours inactive. */
export default function NouvelleAnneePage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const base = REFERENTIELS_ROUTES.annees;

  async function handleSubmit(values: CreateAnneeUniversitaireBody) {
    const created = await run<AnneeUniversitaireResponseDto>("/annees-universitaires", "POST", values);
    if (created) router.push(`${base}/${created.id}`);
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux années universitaires" />
      <div className="mt-4">
        <PageHeader title="Nouvelle année universitaire" description="Les champs marqués d'un * sont obligatoires." />
      </div>
      <AnneeForm
        submitLabel="Créer l'année"
        submitting={submitting}
        apiError={error}
        onSubmit={handleSubmit}
        onCancel={() => router.push(base)}
      />
    </div>
  );
}
