"use client";

import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import type { LaboratoireDetail, LaboratoireSaisie } from "@/lib/types/laboratoires";
import { LaboratoireForm } from "../_components/LaboratoireForm";
import { API_LABORATOIRES, PAGE_LABORATOIRES, pageLaboratoire } from "../_lib/laboratoires";

/** Création d'un laboratoire — POST /laboratoires. */
export default function NouveauLaboratoirePage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();

  async function creer(saisie: LaboratoireSaisie) {
    const laboratoire = await run<LaboratoireDetail>(API_LABORATOIRES, "POST", saisie);
    if (laboratoire) router.push(pageLaboratoire(laboratoire.id));
  }

  return (
    <div>
      <BackLink href={PAGE_LABORATOIRES} label="Retour aux laboratoires" />
      <div className="mt-3">
        <PageHeader title="Créer un laboratoire" description="Le responsable peut être désigné plus tard." />
      </div>
      <LaboratoireForm
        submitLabel="Créer le laboratoire"
        submitting={submitting}
        error={error}
        onSubmit={creer}
        onCancel={() => router.push(PAGE_LABORATOIRES)}
      />
    </div>
  );
}
