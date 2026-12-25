"use client";

import { GraduationCap, Hourglass } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { GroupeCompteurs, type Compteur } from "@/components/GroupeCompteurs";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { ROLES_SIGNATURE_DEPARTEMENT, SIGNATAIRE_DEPARTEMENT } from "./_lib/diplomes";
import { COMPTEURS_LOTS, PAGE_LOTS } from "./_lib/lots-notes";

const DIPLOMES: Compteur[] = [
  {
    statut: SIGNATAIRE_DEPARTEMENT.aSigner,
    label: "À signer",
    icon: GraduationCap,
    lien: "Voir les diplômes à signer",
  },
  {
    statut: "SIGNE_DEPARTEMENT",
    label: "Attendent la direction",
    icon: Hourglass,
    lien: "Voir les diplômes transmis",
  },
];

/** Tableau de bord de l'espace Pédagogie, selon ce que le rôle peut y faire. */
export default function PedagogieDashboardPage() {
  const { user } = useAuthStore();
  const signe = ROLES_SIGNATURE_DEPARTEMENT.some((r) => user?.roles.includes(r));
  return (
    <div>
      <PageHeader title="Tableau de bord" description="Ce qui attend votre décision ou votre signature." />
      <GroupeCompteurs
        id="titre-lots"
        titre="Validation des notes"
        api="/lots-notes"
        page={PAGE_LOTS}
        compteurs={COMPTEURS_LOTS}
      />
      {signe && (
        <GroupeCompteurs
          id="titre-diplomes"
          titre="Diplômes de votre département"
          api="/diplomes"
          page={SIGNATAIRE_DEPARTEMENT.base}
          compteurs={DIPLOMES}
        />
      )}
    </div>
  );
}
