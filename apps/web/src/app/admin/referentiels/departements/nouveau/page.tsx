"use client";

import { useRouter } from "next/navigation";
import type { CreateDepartementBody, DepartementResponseDto } from "@/lib/types/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DepartementForm } from "../../_components/DepartementForm";
import { REFERENTIELS_ROUTES } from "../../_lib/referentiels";
import { useSubmit } from "../../_lib/useSubmit";

/** Création d'un département — POST /departements (ADMIN). */
export default function NouveauDepartementPage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const base = REFERENTIELS_ROUTES.departements;

  async function handleSubmit(values: CreateDepartementBody) {
    const created = await run<DepartementResponseDto>("/departements", "POST", values);
    if (created) router.push(`${base}/${created.id}`);
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux départements" />
      <div className="mt-4">
        <PageHeader title="Nouveau département" description="Les champs marqués d'un * sont obligatoires." />
      </div>
      <DepartementForm
        submitLabel="Créer le département"
        submitting={submitting}
        apiError={error}
        onSubmit={handleSubmit}
        onCancel={() => router.push(base)}
      />
    </div>
  );
}
