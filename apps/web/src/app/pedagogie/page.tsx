"use client";

import { FileCheck2, GraduationCap, Hourglass } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { GroupeCompteurs, GroupesCompteurs, type Compteur } from "@/components/GroupeCompteurs";
import { COMPTEURS_COURS, PAGE_COURS, ROLES_COURS } from "@/components/cours/cours";
import {
  COMPTEURS_REPRISES,
  PAGE_REPRISES_PEDAGOGIE,
  ROLES_REPRISES_PEDAGOGIE,
} from "@/components/reprises/reprises";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { ROLES_SIGNATURE_DEPARTEMENT, SIGNATAIRE_DEPARTEMENT } from "./_lib/diplomes";
import { COMPTEURS_CORRECTIONS, PAGE_CORRECTIONS, ROLES_DECISION_CORRECTION } from "./_lib/corrections";
import { PAGE_DEPOTS_DEPARTEMENT, ROLES_DEPOT_DEPARTEMENT } from "./_lib/depots";
import { COMPTEURS_LOTS, PAGE_LOTS, ROLES_VALIDATION_NOTES } from "./_lib/lots-notes";
import { COMPTEURS_MEMOIRES, PAGE_MEMOIRES, ROLES_GESTION_MEMOIRES } from "./_lib/memoires";
import { COMPTEURS_RECLAMATIONS, PAGE_RECLAMATIONS, ROLES_RECLAMATIONS } from "./_lib/reclamations";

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

const DEPOTS: Compteur[] = [
  {
    statut: "PUBLIE",
    label: "Publiées",
    icon: FileCheck2,
    lien: "Voir les notes publiées",
    source: { api: "/lots-notes/depots", params: {} },
  },
];

/** Tableau de bord de l'espace Pédagogie, selon ce que le rôle peut y faire. */
export default function PedagogieDashboardPage() {
  const { user } = useAuthStore();
  const a = (admis: string[]) => admis.some((r) => user?.roles.includes(r));
  const valide = a(ROLES_VALIDATION_NOTES);
  return (
    <div>
      <PageHeader
        title="Tableau de bord"
        description={
          valide ? "Ce qui attend votre décision ou votre signature." : "Notes définitives de votre département."
        }
      />
      <GroupesCompteurs>
        {valide && (
          <GroupeCompteurs
            id="titre-lots"
            titre="Validation des notes"
            api="/lots-notes"
            page={PAGE_LOTS}
            compteurs={COMPTEURS_LOTS}
          />
        )}
        {a(ROLES_DEPOT_DEPARTEMENT) && (
          <GroupeCompteurs
            id="titre-depots"
            titre="Notes de votre département"
            api="/lots-notes/depots"
            page={PAGE_DEPOTS_DEPARTEMENT}
            compteurs={DEPOTS}
          />
        )}
        {a(ROLES_RECLAMATIONS) && (
          <GroupeCompteurs
            id="titre-reclamations"
            titre="Réclamations sur les notes publiées"
            api="/reclamations-notes"
            page={PAGE_RECLAMATIONS}
            compteurs={COMPTEURS_RECLAMATIONS}
          />
        )}
        {a(ROLES_DECISION_CORRECTION) && (
          <GroupeCompteurs
            id="titre-corrections"
            titre="Corrections de notes publiées"
            api="/corrections-notes"
            page={PAGE_CORRECTIONS}
            compteurs={COMPTEURS_CORRECTIONS}
          />
        )}
        {a(ROLES_COURS) && (
          <GroupeCompteurs
            id="titre-cours"
            titre="Cours"
            api="/cours-scenarises"
            page={PAGE_COURS}
            compteurs={COMPTEURS_COURS}
          />
        )}
        {a(ROLES_REPRISES_PEDAGOGIE) && (
          <GroupeCompteurs
            id="titre-reprises"
            titre="Reprises de cours après abandon"
            api="/circuits/a-traiter"
            page={PAGE_REPRISES_PEDAGOGIE}
            compteurs={COMPTEURS_REPRISES}
          />
        )}
        {a(ROLES_GESTION_MEMOIRES) && (
          <GroupeCompteurs
            id="titre-memoires"
            titre="Mémoires de fin d'études"
            api="/memoires"
            page={PAGE_MEMOIRES}
            compteurs={COMPTEURS_MEMOIRES}
          />
        )}
        {a(ROLES_SIGNATURE_DEPARTEMENT) && (
          <GroupeCompteurs
            id="titre-diplomes"
            titre="Diplômes de votre département"
            api="/diplomes"
            page={SIGNATAIRE_DEPARTEMENT.base}
            compteurs={DIPLOMES}
          />
        )}
      </GroupesCompteurs>
    </div>
  );
}
