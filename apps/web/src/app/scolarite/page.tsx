"use client";

import Link from "next/link";
import { ArrowRight, FileClock, FileEdit, GraduationCap, Inbox, type LucideIcon } from "lucide-react";
import { StatCard } from "@isseg/ui";
import { useAuthStore } from "@/lib/auth";
import type { DossierListItem, StatutDossier } from "@/lib/types/inscriptions";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { LinkButton } from "@/app/bibliotheque/_components/ui";

const COMPTEURS: { statut: StatutDossier; label: string; icon: LucideIcon; lien: string }[] = [
  { statut: "SOUMIS", label: "À prendre en traitement", icon: Inbox, lien: "Voir les dossiers soumis" },
  { statut: "EN_TRAITEMENT", label: "En traitement", icon: FileClock, lien: "Voir les dossiers en traitement" },
  { statut: "BROUILLON", label: "Brouillons", icon: FileEdit, lien: "Voir les brouillons" },
  { statut: "INSCRIT", label: "Étudiants inscrits", icon: GraduationCap, lien: "Voir les inscrits" },
];

/** Compteur d'un statut : total de la liste filtrée, une seule ligne demandée. */
function CompteurStatut({ statut, label, icon, lien }: (typeof COMPTEURS)[number]) {
  const { accessToken } = useAuthStore();
  const { meta, status, error } = usePaginatedFetch<DossierListItem>("/dossiers-inscription", {
    token: accessToken,
    limit: 1,
    params: { statut },
    enabled: !!accessToken,
  });
  return (
    <div className="min-w-0">
      <StatCard label={label} icon={icon} status={status} value={String(meta?.total ?? 0)} errorMessage={error} />
      <Link
        href={`/scolarite/dossiers?statut=${statut}`}
        className="mt-2 inline-flex items-center gap-1 px-1 text-sm text-navy/60 hover:text-navy"
      >
        {lien}
        <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
      </Link>
    </div>
  );
}

/** Tableau de bord de la Scolarité : dossiers de l'année universitaire active, par statut. */
export default function ScolariteDashboardPage() {
  return (
    <div>
      <PageHeader
        title="Tableau de bord"
        description="Dossiers d'inscription de l'année universitaire active."
        action={<LinkButton href="/scolarite/dossiers/nouveau">Nouveau dossier</LinkButton>}
      />
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {COMPTEURS.map((c) => (
          <CompteurStatut key={c.statut} {...c} />
        ))}
      </div>
    </div>
  );
}
