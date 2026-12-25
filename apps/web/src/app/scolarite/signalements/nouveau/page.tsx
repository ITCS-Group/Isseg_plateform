"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { NouveauSignalement, SignalementScolariteDetail } from "@/lib/types/signalements";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field } from "@/app/bibliotheque/_components/ui";
import { SignalementForm } from "@/app/etudiant/_components/SignalementForm";
import { EtudiantPicker, type EtudiantOption } from "../../_components/EtudiantPicker";

const TEXTES = {
  type: "Le signalement concerne",
  etatCivil: "Une erreur d'état civil",
  bourse: "Un problème de bourse",
  attendueHint: "La valeur de l'acte de naissance ou de la pièce d'identité présentée.",
  envoyer: "Ouvrir le signalement",
};

/** Signalement ouvert au guichet pour un étudiant — POST /signalements-scolarite. */
export default function NouveauSignalementScolaritePage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const [etudiant, setEtudiant] = useState<EtudiantOption | null>(null);
  const matricule = etudiant?.matricule;

  async function ouvrir(contenu: NouveauSignalement) {
    const s = await run<SignalementScolariteDetail>("/signalements-scolarite", "POST", { matricule, ...contenu });
    if (s) router.replace(`/scolarite/signalements/${s.id}`);
  }

  return (
    <div>
      <BackLink href="/scolarite/signalements" label="Retour aux signalements" />
      <div className="mt-3">
        <PageHeader
          title="Nouveau signalement"
          description="Pour un étudiant qui se présente à la Scolarité. Il en est notifié et suit la réponse dans son espace."
        />
      </div>
      <SignalementForm textes={TEXTES} pret={!!matricule} pending={submitting} error={error} onSubmit={ouvrir}>
        <Field label="Étudiant" htmlFor="etudiant" required wide>
          <EtudiantPicker id="etudiant" value={etudiant} onChange={setEtudiant} disabled={submitting} />
        </Field>
      </SignalementForm>
    </div>
  );
}
