"use client";

import { useRouter } from "next/navigation";
import type { ContenuCours, DetailCours } from "@/lib/types/cours";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { CoursForm } from "./CoursForm";

/** Création d'un cours — POST /cours-scenarises. */
export function NouveauCours({ base, choixTitulaire = false }: { base: string; choixTitulaire?: boolean }) {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();

  async function creer(contenu: ContenuCours) {
    const cours = await run<DetailCours>("/cours-scenarises", "POST", contenu);
    if (cours) router.push(`${base}/${cours.id}`);
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux cours" />
      <div className="mt-4">
        <PageHeader
          title="Nouveau cours"
          description="La DGA Études le valide avant qu'il soit donné à une classe."
        />
      </div>
      <CoursForm
        choixTitulaire={choixTitulaire}
        submitLabel="Créer le cours"
        submitting={submitting}
        apiError={error}
        onSubmit={(contenu) => void creer(contenu)}
        onCancel={() => router.push(base)}
      />
    </div>
  );
}
