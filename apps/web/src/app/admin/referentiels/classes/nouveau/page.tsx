"use client";

import { useRouter } from "next/navigation";
import type { ClasseResponseDto, CreateClasseBody } from "@/lib/types/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { ClasseForm } from "../../_components/ClasseForm";
import { REFERENTIELS_ROUTES } from "../../_lib/referentiels";
import { useSubmit } from "../../_lib/useSubmit";

/** Création d'une classe — POST /classes (ADMIN). */
export default function NouvelleClassePage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const base = REFERENTIELS_ROUTES.classes;

  async function handleSubmit(values: CreateClasseBody) {
    const created = await run<ClasseResponseDto>("/classes", "POST", values);
    if (created) router.push(`${base}/${created.id}`);
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux classes" />
      <div className="mt-4">
        <PageHeader title="Nouvelle classe" description="Les champs marqués d'un * sont obligatoires." />
      </div>
      <ClasseForm
        submitLabel="Créer la classe"
        submitting={submitting}
        apiError={error}
        onSubmit={handleSubmit}
        onCancel={() => router.push(base)}
      />
    </div>
  );
}
