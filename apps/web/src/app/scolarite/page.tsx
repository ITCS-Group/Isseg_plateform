"use client";

import Link from "next/link";
import {
  ArrowRight,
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
  type LucideIcon,
} from "lucide-react";
import { StatCard } from "@isseg/ui";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { LinkButton } from "@/app/bibliotheque/_components/ui";
import { ROLES_DEMANDES_DOCUMENTS } from "./_lib/documents";

interface Compteur {
  statut: string;
  label: string;
  icon: LucideIcon;
  lien: string;
}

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

/** Compteur d'un statut : total de la liste filtrée, une seule ligne demandée. */
function CompteurStatut({ api, page, statut, label, icon, lien }: Compteur & { api: string; page: string }) {
  const { accessToken } = useAuthStore();
  const { meta, status, error } = usePaginatedFetch<unknown>(api, {
    token: accessToken,
    limit: 1,
    params: { statut },
    enabled: !!accessToken,
  });
  return (
    <div className="min-w-0">
      <StatCard label={label} icon={icon} status={status} value={String(meta?.total ?? 0)} errorMessage={error} />
      <Link
        href={`${page}?statut=${statut}`}
        className="mt-2 inline-flex items-center gap-1 px-1 text-sm text-navy/60 hover:text-navy"
      >
        {lien}
        <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
      </Link>
    </div>
  );
}

/** Compteurs d'une même démarche ; `api` et `page` filtrent toutes deux par `?statut=`. */
function GroupeCompteurs({
  id,
  titre,
  api,
  page,
  compteurs,
}: {
  id: string;
  titre: string;
  api: string;
  page: string;
  compteurs: Compteur[];
}) {
  return (
    <section className="mt-6" aria-labelledby={id}>
      <h2 id={id} className="text-base font-semibold text-navy">
        {titre}
      </h2>
      <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {compteurs.map((c) => (
          <CompteurStatut key={c.statut} api={api} page={page} {...c} />
        ))}
      </div>
    </section>
  );
}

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
