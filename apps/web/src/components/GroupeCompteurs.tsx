"use client";

import type { ReactNode } from "react";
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

/**
 * Place qu'occupe un groupe sur une ligne de quatre cartes, selon son nombre de
 * cartes (un peu moins que le compte exact : l'étirement fait le reste).
 */
const LARGEURS: Record<number, string> = {
  1: "sm:basis-[calc(50%-0.6rem)] xl:basis-[calc(25%-0.85rem)]",
  2: "sm:basis-full xl:basis-[calc(50%-0.6rem)]",
  3: "sm:basis-full xl:basis-[calc(75%-0.35rem)]",
};

/** Colonnes d'un groupe : jamais plus que de cartes, et pas de case vide en bout de ligne. */
const COLONNES: Record<number, string> = {
  1: "",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 sm:[&>:last-child]:col-span-2 xl:grid-cols-3 xl:[&>:last-child]:col-span-1",
  4: "sm:grid-cols-2 xl:grid-cols-4",
  5: "sm:grid-cols-2 sm:[&>:last-child]:col-span-2 xl:grid-cols-5 xl:[&>:last-child]:col-span-1",
};

/** Groupes d'un tableau de bord : côte à côte dès qu'ils tiennent, étirés sur toute la largeur. */
export function GroupesCompteurs({ children }: { children: ReactNode }) {
  return <div className="sm:flex sm:flex-wrap sm:gap-x-4">{children}</div>;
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
    <section
      className={`mt-6 min-w-0 sm:flex sm:grow sm:flex-col ${LARGEURS[compteurs.length] ?? "sm:basis-full"}`}
      aria-labelledby={id}
    >
      <h2 id={id} className="text-base font-semibold text-navy">
        {titre}
      </h2>
      <div className={`mt-auto grid grid-cols-1 gap-4 pt-3 ${COLONNES[compteurs.length] ?? COLONNES[4]}`}>
        {compteurs.map((c) => (
          <CompteurStatut key={c.statut} api={api} page={page} {...c} />
        ))}
      </div>
    </section>
  );
}
