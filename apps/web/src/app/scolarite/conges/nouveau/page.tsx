"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CongeScolariteDetail, ContenuConge } from "@/lib/types/conges-scolarite";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field } from "@/app/bibliotheque/_components/ui";
import { CongeForm } from "../../_components/CongeForm";
import { EtudiantPicker, type EtudiantOption } from "../../_components/EtudiantPicker";

/** Demande de congé constituée pour un étudiant (brouillon) — POST /conges-academiques. */
export default function NouveauCongePage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const [etudiant, setEtudiant] = useState<EtudiantOption | null>(null);
  const matricule = etudiant?.matricule;

  async function creer(contenu: ContenuConge) {
    const conge = await run<CongeScolariteDetail>("/conges-academiques", "POST", { matricule, ...contenu });
    if (conge) router.replace(`/scolarite/conges/${conge.id}`);
  }

  return (
    <div>
      <BackLink href="/scolarite/conges" label="Retour aux congés" />
      <div className="mt-3">
        <PageHeader
          title="Nouvelle demande de congé"
          description="La demande est d'abord un brouillon, invisible pour l'étudiant. Les justificatifs se joignent ensuite."
        />
      </div>
      <CongeForm
        pret={!!matricule}
        submitLabel="Créer le brouillon"
        pending={submitting}
        error={error}
        onSubmit={creer}
      >
        <Field label="Étudiant" htmlFor="etudiant" required wide>
          <EtudiantPicker id="etudiant" value={etudiant} onChange={setEtudiant} disabled={submitting} />
        </Field>
      </CongeForm>
    </div>
  );
}
