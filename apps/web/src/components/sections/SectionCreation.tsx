"use client";

import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import type { CreateSectionBody, SectionAcademique } from "@/lib/types/sections";
import { SectionForm } from "./SectionForm";

/** Création d'une section — POST /sections (ADMIN, DGA_ETUDES). `base` : page de la liste. */
export function SectionCreation({ base }: { base: string }) {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();

  async function handleSubmit(values: CreateSectionBody) {
    const creee = await run<SectionAcademique>("/sections", "POST", values);
    if (creee) router.push(`${base}/${creee.id}`);
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux sections" />
      <div className="mt-4">
        <PageHeader
          title="Nouvelle section"
          description="Le chef de section se désigne ensuite, sur la fiche de la section."
        />
      </div>
      <SectionForm
        submitLabel="Créer la section"
        submitting={submitting}
        apiError={error}
        onSubmit={handleSubmit}
        onCancel={() => router.push(base)}
      />
    </div>
  );
}
