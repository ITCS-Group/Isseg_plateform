"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, GraduationCap, Inbox, Library, LifeBuoy } from "lucide-react";
import { StatCard } from "@isseg/ui";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { STATUT_DOSSIER_LABELS, STATUT_DOSSIER_STYLES } from "@/app/scolarite/_lib/inscriptions";
import { useAuthStore } from "@/lib/auth";
import type { DossierListItem } from "@/lib/types/inscriptions";
import type { RequeteResponseDto } from "@/lib/types/support-it";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";

/** Lignes des listes « récentes » : un aperçu, la liste complète est dans l'espace concerné. */
const APERCU = 5;

const jour = (iso: string) => new Date(iso).toLocaleDateString("fr-FR");

/** Miroir partiel de BibliothequeStatsResponseDto. */
interface StatsBibliotheque {
  empruntsEnCours: number;
  empruntsEnRetard: number;
}

function Bloc({ id, titre, lien, children }: { id: string; titre: string; lien?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-2xl border border-navy/10 bg-white p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="text-base font-semibold text-navy">
          {titre}
        </h2>
        {lien}
      </div>
      {children}
    </section>
  );
}

function DossiersRecents({ token }: { token: string | null }) {
  const { data, status, error, refetch } = usePaginatedFetch<DossierListItem>("/dossiers-inscription", {
    token,
    limit: APERCU,
    enabled: !!token,
  });
  return (
    <Bloc
      id="titre-dossiers"
      titre="Derniers dossiers d'inscription"
      lien={
        <Link href="/scolarite/dossiers" className="inline-flex items-center gap-1 text-sm text-navy/60 hover:text-navy">
          Tous les dossiers
          <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </Link>
      }
    >
      {status === "loading" && <LoadingState label="Chargement des dossiers…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && !data?.length && <EmptyState message="Aucun dossier pour l'année en cours." />}
      {status === "ready" && !!data?.length && (
        <ul className="mt-2 divide-y divide-navy/10">
          {data.map((d) => (
            <li key={d.id}>
              <Link href={`/scolarite/dossiers/${d.id}`} className="block py-3 hover:bg-page">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 break-words text-sm font-medium text-navy">
                    {d.etudiantPrenom} {d.etudiantNom}
                  </span>
                  <StatusBadge
                    label={STATUT_DOSSIER_LABELS[d.statutDossier]}
                    className={STATUT_DOSSIER_STYLES[d.statutDossier]}
                  />
                </span>
                <span className="mt-0.5 block break-words text-xs text-navy/60">
                  {d.filiere} · {d.classeLibelle}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Bloc>
  );
}

function DemandesSupport({
  data,
  status,
  error,
  refetch,
}: Pick<ReturnType<typeof usePaginatedFetch<RequeteResponseDto>>, "data" | "status" | "error" | "refetch">) {
  return (
    <Bloc id="titre-support" titre="Support informatique : demandes ouvertes">
      {status === "loading" && <LoadingState label="Chargement des demandes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && !data?.length && <EmptyState message="Aucune demande ouverte." />}
      {status === "ready" && !!data?.length && (
        <ul className="mt-2 divide-y divide-navy/10">
          {data.map((r) => (
            <li key={r.id} className="py-3">
              <p className="line-clamp-2 break-words text-sm text-navy">{r.description}</p>
              <p className="mt-0.5 break-words text-xs text-navy/60">
                {r.demandeurPrenom} {r.demandeurNom} · {jour(r.dateOuverture)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Bloc>
  );
}

/**
 * Tableau de bord de l'administration : quatre compteurs et deux aperçus, tous
 * lus sur les routes ouvertes à ADMIN. Chaque bloc a ses propres états, un
 * module en panne ne masque pas les autres.
 */
export default function AdminDashboardPage() {
  const { user, accessToken } = useAuthStore();
  const admis = !!user?.roles.includes("ADMIN");
  const jeton = admis ? accessToken : null;

  const effectif = useResource<{ effectifInscrit: number }>("/dossiers-inscription/stats", jeton);
  const biblio = useResource<StatsBibliotheque>("/bibliotheque/stats/dashboard", jeton);
  const soumis = usePaginatedFetch<unknown>("/dossiers-inscription", {
    token: jeton,
    limit: 1,
    params: { statut: "SOUMIS" },
    enabled: !!jeton,
  });
  const support = usePaginatedFetch<RequeteResponseDto>("/requetes", {
    token: jeton,
    limit: APERCU,
    params: { statut: "OUVERTE" },
    enabled: !!jeton,
  });

  return (
    <div className="p-4 md:p-6">
      <PageHeader title="Tableau de bord" description="L'activité de l'établissement, pour l'année universitaire active." />

      {!admis ? (
        <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-5 text-sm text-navy" role="alert">
          Ces données sont réservées au rôle ADMIN. Votre compte ouvre cet espace sans pouvoir les lire.
        </div>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Étudiants inscrits"
              icon={GraduationCap}
              status={effectif.status}
              errorMessage={effectif.error}
              value={String(effectif.data?.effectifInscrit ?? 0)}
            />
            <StatCard
              label="Dossiers à prendre en traitement"
              icon={Inbox}
              status={soumis.status}
              errorMessage={soumis.error}
              value={String(soumis.meta?.total ?? 0)}
            />
            <StatCard
              label="Prêts de la bibliothèque"
              icon={Library}
              status={biblio.status}
              errorMessage={biblio.error}
              value={String(biblio.data?.empruntsEnCours ?? 0)}
              delta={biblio.data ? `${biblio.data.empruntsEnRetard} en retard` : undefined}
              deltaTone={biblio.data?.empruntsEnRetard ? "negative" : "positive"}
            />
            <StatCard
              label="Demandes de support ouvertes"
              icon={LifeBuoy}
              status={support.status}
              errorMessage={support.error}
              value={String(support.meta?.total ?? 0)}
            />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 xl:grid-cols-2">
            <DossiersRecents token={jeton} />
            <DemandesSupport {...support} />
          </div>
        </>
      )}
    </div>
  );
}
