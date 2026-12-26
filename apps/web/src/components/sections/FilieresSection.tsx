"use client";

import Link from "next/link";
import {
  LIST_PAGE_SIZE,
  REFERENTIELS_ROUTES,
  ROLE_ECRITURE_REFERENTIELS,
} from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { useAuthStore } from "@/lib/auth";
import type { FiliereResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";

/** Filières rattachées à une section — GET /filieres?sectionId=. */
export function FilieresSection({ sectionId }: { sectionId: string }) {
  const { user, accessToken } = useAuthStore();
  const admin = !!user?.roles.includes(ROLE_ECRITURE_REFERENTIELS);
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<FiliereResponseDto>("/filieres", {
    token: accessToken,
    limit: LIST_PAGE_SIZE,
    params: { sectionId },
    enabled: !!accessToken,
  });

  return (
    <section
      aria-labelledby="titre-filieres"
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
    >
      <h2 id="titre-filieres" className="text-base font-semibold text-navy">
        Filières rattachées
      </h2>
      <p className="mt-1 text-sm text-navy/60">
        Le rattachement se fait sur la fiche de la filière, par l&rsquo;administrateur.
      </p>
      {status === "loading" && <LoadingState label="Chargement des filières…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <p className="mt-3 text-sm text-navy">
          Aucune filière : le chef de section n&rsquo;a pour l&rsquo;instant aucune note à valider.
        </p>
      )}
      {status === "ready" && !!data?.length && (
        <>
          <ul className="mt-3 divide-y divide-navy/10">
            {data.map((f) => (
              <li key={f.id} className="break-words py-2 text-sm text-navy">
                {admin ? (
                  <Link
                    href={`${REFERENTIELS_ROUTES.filieres}/${f.id}`}
                    className="underline decoration-navy/30 underline-offset-2 hover:decoration-navy"
                  >
                    {f.nom}
                  </Link>
                ) : (
                  f.nom
                )}{" "}
                <span className="font-mono text-xs text-navy/60">{f.code}</span>
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && (
            <PaginationBar meta={meta} onPageChange={setPage} itemLabel="filière(s)" />
          )}
        </>
      )}
    </section>
  );
}
