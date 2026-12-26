"use client";

import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import type { ContenuFiche, FichePersonnel } from "@/lib/types/personnel";
import { FicheForm } from "../_components/FicheForm";
import { PAGE_PERSONNEL } from "../_lib/personnel";

/** Création d'une fiche — POST /personnels. */
export default function NouvelleFichePage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();

  async function creer({ departementId, ...contenu }: ContenuFiche, utilisateurId: string) {
    const creee = await run<FichePersonnel>("/personnels", "POST", {
      ...contenu,
      utilisateurId,
      ...(departementId && { departementId }),
    });
    if (creee) router.push(`${PAGE_PERSONNEL}/${creee.id}`);
  }

  return (
    <div>
      <BackLink href={PAGE_PERSONNEL} label="Retour au personnel" />
      <div className="mt-4">
        <PageHeader title="Nouvelle fiche" description="Une fiche se rattache à un compte existant, dont elle reprend le nom." />
      </div>
      <FicheForm
        submitLabel="Créer la fiche"
        submitting={submitting}
        apiError={error}
        onSubmit={creer}
        onCancel={() => router.push(PAGE_PERSONNEL)}
      />
    </div>
  );
}
