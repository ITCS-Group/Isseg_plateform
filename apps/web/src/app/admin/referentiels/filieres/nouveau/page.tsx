"use client";

import { useRouter } from "next/navigation";
import type { CreateFiliereBody, FiliereResponseDto } from "@/lib/types/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { FiliereForm, type FiliereFormValues } from "../../_components/FiliereForm";
import { REFERENTIELS_ROUTES } from "../../_lib/referentiels";
import { useSubmit } from "../../_lib/useSubmit";

/** Création d'une filière — POST /filieres (ADMIN). */
export default function NouvelleFilierePage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const base = REFERENTIELS_ROUTES.filieres;

  async function handleSubmit(values: FiliereFormValues) {
    // Champs facultatifs omis s'ils sont vides (CreateFiliereDto n'accepte pas `null`).
    const body: CreateFiliereBody = { code: values.code, nom: values.nom };
    if (values.description) body.description = values.description;
    if (values.departementId) body.departementId = values.departementId;
    if (values.sectionId) body.sectionId = values.sectionId;

    const created = await run<FiliereResponseDto>("/filieres", "POST", body);
    if (created) router.push(`${base}/${created.id}`);
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux filières" />
      <div className="mt-4">
        <PageHeader title="Nouvelle filière" description="Les champs marqués d'un * sont obligatoires." />
      </div>
      <FiliereForm
        submitLabel="Créer la filière"
        submitting={submitting}
        apiError={error}
        onSubmit={handleSubmit}
        onCancel={() => router.push(base)}
      />
    </div>
  );
}
