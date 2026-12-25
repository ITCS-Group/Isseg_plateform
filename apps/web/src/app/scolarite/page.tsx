"use client";

import Link from "next/link";
import {
  ArrowRight,
  FileCheck,
  FileClock,
  FileEdit,
  FileSearch,
  GraduationCap,
  Inbox,
  Receipt,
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

/** Tableau de bord de la Scolarité : dossiers de l'année active et demandes de documents, par statut. */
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
      <section className="mt-6" aria-labelledby="titre-dossiers">
        <h2 id="titre-dossiers" className="text-base font-semibold text-navy">
          Inscriptions de l&rsquo;année active
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {DOSSIERS.map((c) => (
            <CompteurStatut key={c.statut} api="/dossiers-inscription" page="/scolarite/dossiers" {...c} />
          ))}
        </div>
      </section>
      {voitDemandes && (
        <section className="mt-8" aria-labelledby="titre-demandes">
          <h2 id="titre-demandes" className="text-base font-semibold text-navy">
            Demandes de documents officiels
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {DEMANDES.map((c) => (
              <CompteurStatut key={c.statut} api="/demandes-documents" page="/scolarite/documents" {...c} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
