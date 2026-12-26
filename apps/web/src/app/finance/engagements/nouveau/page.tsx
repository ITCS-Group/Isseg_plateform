"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { ContenuEngagement, Engagement } from "@/lib/types/engagements";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { EngagementForm } from "../../_components/EngagementForm";
import { PAGE_ENGAGEMENTS, peutConstituer } from "../../_lib/engagements";

/** Constitution d'un dossier d'engagement (brouillon) — POST /engagements-depense. */
export default function NouvelEngagementPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { submitting, error, run } = useSubmit();
  /**
   * Réponse perdue puis nouvel envoi : la même clé rend le dossier déjà créé.
   * Un contenu modifié prend une autre clé, l'API rendrait sinon l'ancien.
   */
  const envoi = useRef<{ contenu: string; cle?: string } | null>(null);

  async function creer(contenu: ContenuEngagement) {
    const texte = JSON.stringify(contenu);
    if (envoi.current?.contenu !== texte) {
      // Absente hors HTTPS et localhost : la clé est alors omise, l'API l'admet.
      envoi.current = { contenu: texte, cle: crypto.randomUUID?.() };
    }
    const dossier = await run<Engagement>("/engagements-depense", "POST", {
      ...contenu,
      cleIdempotence: envoi.current.cle,
    });
    if (dossier) router.replace(`${PAGE_ENGAGEMENTS}/${dossier.id}`);
  }

  return (
    <div>
      <BackLink href={PAGE_ENGAGEMENTS} label="Retour aux engagements" />
      <div className="mt-3">
        <PageHeader
          title="Nouveau dossier d'engagement"
          description="Le dossier est d'abord un brouillon. Les pièces se joignent ensuite, avant la transmission au contrôle financier."
        />
      </div>
      {peutConstituer(user?.roles ?? []) ? (
        <EngagementForm submitLabel="Créer le brouillon" pending={submitting} error={error} onSubmit={creer} />
      ) : (
        <EmptyState message="La constitution des dossiers est réservée à la DAF." />
      )}
    </div>
  );
}
