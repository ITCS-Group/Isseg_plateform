"use client";

import { useRouter } from "next/navigation";
import type { NouveauSignalement, SignalementDetail } from "@/lib/types/signalements";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { SignalementForm } from "../../_components/SignalementForm";

const TEXTES = {
  type: "Votre signalement concerne",
  etatCivil: "Une erreur dans mon état civil",
  bourse: "Un problème de bourse",
  attendueHint: "La valeur de votre acte de naissance ou de votre pièce d'identité.",
  envoyer: "Envoyer le signalement",
};

/** Dépôt d'un signalement — POST /signalements-scolarite/mes-signalements. */
export default function NouveauSignalementPage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();

  async function deposer(contenu: NouveauSignalement) {
    const s = await run<SignalementDetail>("/signalements-scolarite/mes-signalements", "POST", contenu);
    if (s) router.replace(`/etudiant/signalements/${s.id}`);
  }

  return (
    <div>
      <BackLink href="/etudiant/signalements" label="Retour aux signalements" />
      <div className="mt-3">
        <PageHeader
          title="Faire un signalement"
          description="La Scolarité l'examine et vous répond ici. Votre dossier n'est pas modifié automatiquement."
        />
      </div>
      <SignalementForm textes={TEXTES} pending={submitting} error={error} onSubmit={deposer} />
    </div>
  );
}
