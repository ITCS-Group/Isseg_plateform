"use client";

import {
  CalendarClock,
  CalendarDays,
  FileCheck,
  FileClock,
  FileEdit,
  FileSearch,
  Flag,
  GraduationCap,
  Inbox,
  PackageCheck,
  PenLine,
  Receipt,
  Send,
} from "lucide-react";
import { GroupeCompteurs, GroupesCompteurs, type Compteur } from "@/components/GroupeCompteurs";
import { COMPTEURS_REPRISES, PAGE_ABANDONS_SCOLARITE } from "@/components/reprises/reprises";
import { useAuthStore } from "@/lib/auth";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { LinkButton } from "@/app/bibliotheque/_components/ui";
import { ROLES_DIPLOMES } from "./_lib/diplomes";
import { ROLES_DEMANDES_DOCUMENTS } from "./_lib/documents";

const DOSSIERS: Compteur[] = [
  { statut: "SOUMIS", label: "À prendre en traitement", icon: Inbox, lien: "Voir les dossiers soumis" },
  { statut: "EN_TRAITEMENT", label: "En traitement", icon: FileClock, lien: "Voir les dossiers en traitement" },
  { statut: "BROUILLON", label: "Brouillons", icon: FileEdit, lien: "Voir les brouillons" },
  { statut: "INSCRIT", label: "Étudiants inscrits", icon: GraduationCap, lien: "Voir les inscrits" },
];

const DEMANDES: Compteur[] = [
  { statut: "DEPOSEE", label: "À examiner", icon: FileSearch, lien: "Voir les demandes à examiner" },
  { statut: "CONFORME", label: "Conformes", icon: FileCheck, lien: "Voir les demandes conformes" },
  { statut: "PAIEMENT_CONSTATE", label: "Paiement constaté", icon: Receipt, lien: "Voir les demandes payées" },
];

const DIPLOMES: Compteur[] = [
  { statut: "ELABORE", label: "Attendent le département", icon: PenLine, lien: "Voir les diplômes au département" },
  { statut: "SIGNE_DEPARTEMENT", label: "Attendent la direction", icon: PenLine, lien: "Voir les diplômes à la direction" },
  { statut: "SIGNE_DIRECTION", label: "Signés, à remettre", icon: PackageCheck, lien: "Voir les diplômes signés" },
];

const SIGNALEMENTS: Compteur[] = [
  { statut: "OUVERT", label: "À traiter", icon: Flag, lien: "Voir les signalements à traiter" },
  { statut: "TRANSMIS", label: "Transmis, à clore", icon: Send, lien: "Voir les signalements transmis" },
];

const CONGES: Compteur[] = [
  { statut: "BROUILLON", label: "Brouillons à soumettre", icon: CalendarDays, lien: "Voir les brouillons de congé" },
  { statut: "EN_INSTRUCTION", label: "En instruction", icon: CalendarClock, lien: "Voir les congés en instruction" },
];

/** Tableau de bord de la Scolarité : dossiers de l'année active, demandes et signalements, par statut. */
export default function ScolariteDashboardPage() {
  const { user } = useAuthStore();
  const voitDemandes = ROLES_DEMANDES_DOCUMENTS.some((r) => user?.roles.includes(r));
  const voitDiplomes = ROLES_DIPLOMES.some((r) => user?.roles.includes(r));
  return (
    <div>
      <PageHeader
        title="Tableau de bord"
        description="Dossiers et demandes, par étape de traitement."
        action={<LinkButton href="/scolarite/dossiers/nouveau">Nouveau dossier</LinkButton>}
      />
      <GroupesCompteurs>
        <GroupeCompteurs
          id="titre-dossiers"
          titre="Inscriptions de l'année active"
          api="/dossiers-inscription"
          page="/scolarite/dossiers"
          compteurs={DOSSIERS}
        />
        {voitDemandes && (
          <GroupeCompteurs
            id="titre-demandes"
            titre="Demandes de documents officiels"
            api="/demandes-documents"
            page="/scolarite/documents"
            compteurs={DEMANDES}
          />
        )}
        <GroupeCompteurs
          id="titre-reprises"
          titre="Abandons et reprises"
          api="/abandons"
          page={PAGE_ABANDONS_SCOLARITE}
          compteurs={COMPTEURS_REPRISES}
        />
        {voitDiplomes && (
          <GroupeCompteurs
            id="titre-diplomes"
            titre="Diplômes"
            api="/diplomes"
            page="/scolarite/diplomes"
            compteurs={DIPLOMES}
          />
        )}
        <GroupeCompteurs
          id="titre-signalements"
          titre="Signalements d'état civil et de bourse"
          api="/signalements-scolarite"
          page="/scolarite/signalements"
          compteurs={SIGNALEMENTS}
        />
        <GroupeCompteurs
          id="titre-conges"
          titre="Congés académiques"
          api="/conges-academiques"
          page="/scolarite/conges"
          compteurs={CONGES}
        />
      </GroupesCompteurs>
    </div>
  );
}
