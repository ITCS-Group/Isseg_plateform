"use client";

import Link from "next/link";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { StatCard } from "@isseg/ui";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";

export interface Compteur {
  statut: string;
  label: string;
  icon: LucideIcon;
  lien: string;
  /** Autre source que la liste filtrée par statut : appel et paramètres. */
  source?: { api: string; params: Record<string, string> };
}

/** Compteur d'un statut : total de la liste filtrée, une seule ligne demandée. */
function CompteurStatut({
  api,
  page,
  statut,
  label,
  icon,
  lien,
  source,
}: Compteur & { api: string; page: string }) {
  const { accessToken } = useAuthStore();
  const { meta, status, error } = usePaginatedFetch<unknown>(source?.api ?? api, {
    token: accessToken,
    limit: 1,
    params: source?.params ?? { statut },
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
export function GroupeCompteurs({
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
