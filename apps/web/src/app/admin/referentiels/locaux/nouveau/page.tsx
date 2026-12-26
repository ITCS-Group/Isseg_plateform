"use client";

import { useRouter } from "next/navigation";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import type { ContenuLocal, Local } from "@/lib/types/locaux";
import { LocalForm } from "../../_components/LocalForm";
import { API_LOCAUX } from "../../_lib/locaux";
import { REFERENTIELS_ROUTES } from "../../_lib/referentiels";
import { useSubmit } from "../../_lib/useSubmit";

/** Création d'un local — POST /locaux (ADMIN). Son code unique empêche un doublon. */
export default function NouveauLocalPage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const base = REFERENTIELS_ROUTES.locaux;

  async function handleSubmit({ capacite, ...values }: ContenuLocal) {
    const created = await run<Local>(API_LOCAUX, "POST", { ...values, capacite: capacite ?? undefined });
    if (created) router.push(`${base}/${created.id}`);
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux locaux" />
      <div className="mt-4">
        <PageHeader title="Nouveau local" description="Les champs marqués d'un * sont obligatoires." />
      </div>
      <LocalForm
        submitLabel="Créer le local"
        submitting={submitting}
        apiError={error}
        onSubmit={handleSubmit}
        onCancel={() => router.push(base)}
      />
    </div>
  );
}
