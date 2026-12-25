"use client";

import { GraduationCap, Hourglass } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { GroupeCompteurs, type Compteur } from "@/components/GroupeCompteurs";
import { EmptyState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { ROLES_SIGNATURE_DEPARTEMENT, SIGNATAIRE_DEPARTEMENT } from "./_lib/diplomes";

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
      <PageHeader
        title="Tableau de bord"
        description={signe ? "Ce qui attend votre signature." : "Espace en construction."}
      />
      {signe ? (
        <GroupeCompteurs
          id="titre-diplomes"
          titre="Diplômes de votre département"
          api="/diplomes"
          page={SIGNATAIRE_DEPARTEMENT.base}
          compteurs={DIPLOMES}
        />
      ) : (
        <EmptyState message="Aucun écran n'est encore disponible pour votre rôle dans cet espace." />
      )}
    </div>
  );
}
