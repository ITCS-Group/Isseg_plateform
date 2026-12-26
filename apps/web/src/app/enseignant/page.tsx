"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { CoursClasse } from "@/lib/types/feuille-notes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";

/** Cours de l'enseignant, un par classe — GET /cours-classes, limité par l'API à ses cours. */
export default function MesCoursPage() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<CoursClasse>("/cours-classes", {
    token: accessToken,
    limit: 24,
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader title="Mes cours" description="Ouvrez un cours pour saisir ses notes." />
      {status === "loading" && <LoadingState label="Chargement des cours…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message="Aucun cours ne vous est attribué pour une classe." />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((c) => (
              <li key={c.id} className="min-w-0">
                <Link
                  href={`/enseignant/cours/${c.id}`}
                  className="block h-full rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
                >
                  <p className="break-words font-semibold text-navy">{c.coursTitre}</p>
                  <p className="mt-1 break-words text-sm text-navy/60">
                    {c.coursCode} · {c.classeLibelle}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="cours" />}
        </>
      )}
    </div>
  );
}
