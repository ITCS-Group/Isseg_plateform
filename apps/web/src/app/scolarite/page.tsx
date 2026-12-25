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
  Receipt,
  Send,
} from "lucide-react";
import { GroupeCompteurs, type Compteur } from "@/components/GroupeCompteurs";
import { useAuthStore } from "@/lib/auth";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { LinkButton } from "@/app/bibliotheque/_components/ui";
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
  return (
    <div>
      <PageHeader
        title="Tableau de bord"
        description="Dossiers et demandes, par étape de traitement."
        action={<LinkButton href="/scolarite/dossiers/nouveau">Nouveau dossier</LinkButton>}
      />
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
    </div>
  );
}
