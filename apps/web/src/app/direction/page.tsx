"use client";

import { GraduationCap, PackageCheck } from "lucide-react";
import { GroupeCompteurs, type Compteur } from "@/components/GroupeCompteurs";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { STATUT_A_SIGNER } from "./_lib/diplomes";

const DIPLOMES: Compteur[] = [
  { statut: STATUT_A_SIGNER, label: "À signer", icon: GraduationCap, lien: "Voir les diplômes à signer" },
  {
    statut: "SIGNE_DIRECTION",
    label: "Signés, à remettre",
    icon: PackageCheck,
    lien: "Voir les diplômes signés",
  },
];

/** Tableau de bord de la direction : ce qui attend sa décision. */
export default function DirectionDashboardPage() {
  return (
    <div>
      <PageHeader title="Tableau de bord" description="Ce qui attend votre signature." />
      <GroupeCompteurs
        id="titre-diplomes"
        titre="Diplômes"
        api="/diplomes"
        page="/direction/diplomes"
        compteurs={DIPLOMES}
      />
    </div>
  );
}
