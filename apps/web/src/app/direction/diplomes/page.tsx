"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { DiplomeInstruit } from "@/lib/types/diplomes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { DIPLOME_DIRECTION_BADGES, STATUT_A_SIGNER, STATUTS_DIPLOME } from "../_lib/diplomes";

/**
 * Diplômes — GET /diplomes (paginé). Sans `?statut=`, la liste s'ouvre sur
 * ceux qui attendent la signature de la direction.
 */
function DiplomesListe() {
  const { accessToken } = useAuthStore();
  const statutUrl = useSearchParams().get("statut");
  const [statut, setStatut] = useState<string>(
    STATUTS_DIPLOME.some((s) => s === statutUrl) ? (statutUrl as string) : STATUT_A_SIGNER,
  );

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<DiplomeInstruit>("/diplomes", {
    token: accessToken,
    limit: 20,
    params: statut ? { statut } : {},
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader
        title="Diplômes"
        description="Élaborés par la Scolarité, signés par le chef de département, puis par vous."
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Field label="Statut" htmlFor="filtre-statut">
          <select
            id="filtre-statut"
            value={statut}
            onChange={(e) => {
              setStatut(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">Tous</option>
            {STATUTS_DIPLOME.map((s) => (
              <option key={s} value={s}>
                {DIPLOME_DIRECTION_BADGES[s].label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement des diplômes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            statut === STATUT_A_SIGNER ? "Aucun diplôme n'attend votre signature." : "Aucun diplôme dans cet état."
          }
        />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/direction/diplomes/${d.id}`}
                  className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
                >
                  <p className="break-words font-medium text-navy">
                    {d.etudiant.prenom} {d.etudiant.nom}
                  </p>
                  <p className="mt-1 break-words text-sm text-navy/60">{d.intitule}</p>
                  <p className="mt-1 text-xs text-navy/60">
                    {d.etudiant.matricule ?? "Sans matricule"} · {d.anneeLibelle}
                  </p>
                  <div className="mt-2">
                    <StatusBadge {...DIPLOME_DIRECTION_BADGES[d.statut]} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {/* Tablette et desktop : tableau */}
          <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 text-navy/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Étudiant</th>
                  <th className="px-4 py-3 font-medium">Diplôme</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Signé par le département le</th>
                  <th className="px-4 py-3 font-medium">État</th>
                </tr>
              </thead>
              <tbody>
                {data.map((d) => (
                  <tr key={d.id} className="border-b border-navy/5 last:border-0">
                    <td className="px-4 py-3">
                      <Link
                        href={`/direction/diplomes/${d.id}`}
                        className="font-medium text-navy underline-offset-2 hover:underline"
                      >
                        {d.etudiant.prenom} {d.etudiant.nom}
                      </Link>
                      <p className="text-xs text-navy/60">{d.etudiant.matricule ?? "Sans matricule"}</p>
                    </td>
                    <td className="break-words px-4 py-3 text-navy/70">
                      {d.intitule}
                      <p className="text-xs text-navy/60">{d.anneeLibelle}</p>
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-navy/70 lg:table-cell">
                      {formatDate(d.signatureDepartement?.le)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge {...DIPLOME_DIRECTION_BADGES[d.statut]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="diplôme(s)" />}
        </>
      )}
    </div>
  );
}

export default function DiplomesDirectionPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des diplômes…" />}>
      <DiplomesListe />
    </Suspense>
  );
}
