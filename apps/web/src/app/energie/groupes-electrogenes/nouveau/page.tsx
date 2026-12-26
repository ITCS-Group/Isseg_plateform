"use client";

import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { useAuthStore } from "@/lib/auth";
import type { GroupeElectrogene } from "@/lib/types/energie";
import { GroupeForm, type ContenuGroupe } from "../../_components/GroupeForm";
import { API_GROUPES, gereGroupes, PAGE_GROUPES } from "../../_lib/energie";

/** Enregistrement d'un groupe — POST /groupes-electrogenes. Son code unique empêche un doublon. */
export default function NouveauGroupePage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { submitting, error, run } = useSubmit();

  async function creer({ localId, seuilAlerteLitres, ...contenu }: ContenuGroupe) {
    const cree = await run<GroupeElectrogene>(API_GROUPES, "POST", {
      ...contenu,
      localId: localId ?? undefined,
      seuilAlerteLitres: seuilAlerteLitres ?? undefined,
    });
    if (cree) router.push(`${PAGE_GROUPES}/${cree.id}`);
  }

  return (
    <div>
      <BackLink href={PAGE_GROUPES} label="Retour aux groupes" />
      <div className="mt-3">
        <PageHeader title="Nouveau groupe électrogène" />
      </div>
      {gereGroupes(user?.roles ?? []) ? (
        <GroupeForm
          submitLabel="Enregistrer le groupe"
          submitting={submitting}
          apiError={error}
          onSubmit={creer}
          onCancel={() => router.push(PAGE_GROUPES)}
        />
      ) : (
        <EmptyState message="L'enregistrement d'un groupe est réservé au chargé des travaux et à l'administrateur." />
      )}
    </div>
  );
}
