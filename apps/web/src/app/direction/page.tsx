"use client";

import { CalendarClock, CalendarDays, GraduationCap, PackageCheck, PenLine } from "lucide-react";
import { GroupeCompteurs, GroupesCompteurs, type Compteur } from "@/components/GroupeCompteurs";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PAGE_PROJETS } from "@/app/courrier/_lib/projets-actes";
import { COMPTEURS_LOTS, PAGE_LOTS } from "@/app/pedagogie/_lib/lots-notes";
import { CIRCUIT_CONGE, VUE_A_DECIDER } from "./_lib/conges";
import { SIGNATAIRE_DIRECTION } from "./_lib/diplomes";

const DIPLOMES: Compteur[] = [
  {
    statut: SIGNATAIRE_DIRECTION.aSigner,
    label: "À signer",
    icon: GraduationCap,
    lien: "Voir les diplômes à signer",
  },
  {
    statut: "SIGNE_DIRECTION",
    label: "Signés, à remettre",
    icon: PackageCheck,
    lien: "Voir les diplômes signés",
  },
];

const CONGES: Compteur[] = [
  {
    statut: VUE_A_DECIDER,
    label: "À décider",
    icon: CalendarClock,
    lien: "Voir les congés à décider",
    source: { api: "/circuits/a-traiter", params: { circuit: CIRCUIT_CONGE } },
  },
  { statut: "ACCORDE", label: "Accordés", icon: CalendarDays, lien: "Voir les congés accordés" },
];

const PROJETS_ACTES: Compteur[] = [
  { statut: "SOUMIS", label: "À signer", icon: PenLine, lien: "Voir les projets à signer" },
];

/** Tableau de bord de la direction : ce qui attend sa décision. */
export default function DirectionDashboardPage() {
  return (
    <div>
      <PageHeader title="Tableau de bord" description="Ce qui attend votre signature ou votre décision." />
      <GroupesCompteurs>
        <GroupeCompteurs
          id="titre-lots"
          titre="Validation des notes"
          api="/lots-notes"
          page={PAGE_LOTS}
          compteurs={COMPTEURS_LOTS}
        />
        <GroupeCompteurs
          id="titre-diplomes"
          titre="Diplômes"
          api="/diplomes"
          page="/direction/diplomes"
          compteurs={DIPLOMES}
        />
        <GroupeCompteurs
          id="titre-conges"
          titre="Congés académiques"
          api="/conges-academiques"
          page="/direction/conges"
          compteurs={CONGES}
        />
        <GroupeCompteurs
          id="titre-projets"
          titre="Projets d'actes"
          api="/projets-actes"
          page={PAGE_PROJETS}
          compteurs={PROJETS_ACTES}
        />
      </GroupesCompteurs>
    </div>
  );
}
