"use client";

import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { OuvrirMoodle } from "@/components/moodle/LienMoodle";

/** GET /cours-classes/mes-cours. `lienMoodle` nul : le cours n'est pas disponible dans Moodle. */
interface MonCours {
  id: string;
  coursCode: string;
  coursTitre: string;
  enseignant: string;
  classeLibelle: string;
  lienMoodle: string | null;
}

/** Cours de l'étudiant pour l'année universitaire en cours, avec leur accès à Moodle. */
export default function MesCoursPage() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<MonCours>("/cours-classes/mes-cours", {
    token: accessToken,
    limit: 10,
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader title="Mes cours" description="Les cours de votre classe pour l'année universitaire en cours." />

      {status === "loading" && <LoadingState label="Chargement de vos cours…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message="Aucun cours pour cette année. Ils apparaissent ici quand votre inscription est validée et que des cours sont attribués à votre classe." />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((c) => (
              <li
                key={c.id}
                className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <h2 className="break-words text-base font-semibold text-navy">{c.coursTitre}</h2>
                  <p className="mt-1 break-words text-sm text-navy/60">
                    {c.coursCode} · {c.enseignant}
                  </p>
                  <p className="mt-1 break-words text-xs text-navy/60">{c.classeLibelle}</p>
                </div>
                <div className="flex-shrink-0">
                  {c.lienMoodle ? (
                    <OuvrirMoodle url={c.lienMoodle} cours={c.coursTitre} />
                  ) : (
                    <p className="text-sm text-navy/60">Pas de cours en ligne</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="cours" />}
        </>
      )}
    </div>
  );
}
