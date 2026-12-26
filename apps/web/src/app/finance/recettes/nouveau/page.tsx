"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { useAuthStore } from "@/lib/auth";
import type { ContenuOrdreRecettes, OrdreRecettes } from "@/lib/types/recettes";
import { OrdreRecettesForm } from "../../_components/OrdreRecettesForm";
import { API_RECETTES, PAGE_RECETTES, saisitRecettes } from "../../_lib/recettes";

/** Saisie d'un ordre de recettes en brouillon — POST /ordres-recettes. */
export default function NouvelOrdrePage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { submitting, error, run } = useSubmit();
  // Même clé tant que le contenu ne change pas : un renvoi après une coupure rend l'ordre déjà créé.
  const envoi = useRef<{ texte: string; cle?: string }>({ texte: "" });

  async function creer(contenu: ContenuOrdreRecettes) {
    const texte = JSON.stringify(contenu);
    if (envoi.current.texte !== texte) envoi.current = { texte, cle: crypto.randomUUID?.() };
    const ordre = await run<OrdreRecettes>(API_RECETTES, "POST", { ...contenu, cleIdempotence: envoi.current.cle });
    if (ordre) router.replace(`${PAGE_RECETTES}/${ordre.id}`);
  }

  return (
    <div>
      <BackLink href={PAGE_RECETTES} label="Retour aux ordres de recettes" />
      <div className="mt-3">
        <PageHeader
          title="Nouvel ordre de recettes"
          description="L'ordre est d'abord un brouillon. Il reçoit son numéro à l'émission."
        />
      </div>
      {saisitRecettes(user?.roles ?? []) ? (
        <OrdreRecettesForm submitLabel="Créer le brouillon" pending={submitting} error={error} onSubmit={creer} />
      ) : (
        <EmptyState message="La saisie des ordres de recettes est réservée à la DAF." />
      )}
    </div>
  );
}
