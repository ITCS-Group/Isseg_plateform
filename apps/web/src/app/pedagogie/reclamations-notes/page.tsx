"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { ReclamationInstruite } from "@/lib/types/notes-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import {
  badgeReclamation,
  PAGE_RECLAMATIONS,
  ROLES_DECISION_RECLAMATIONS,
  STATUT_RECLAMATION_LABELS,
  STATUTS_RECLAMATION,
} from "../_lib/reclamations";

const TOUS = "TOUS";

/** Réclamations sur les notes publiées — GET /reclamations-notes, les plus anciennes d'abord. */
function ReclamationsListe() {
  const { accessToken, user } = useAuthStore();
  const statutUrl = useSearchParams().get("statut") ?? "";
  const connu = statutUrl === TOUS || STATUTS_RECLAMATION.some((s) => s === statutUrl);
  const [statut, setStatut] = useState(connu ? statutUrl : "DEPOSEE");
  const decide = ROLES_DECISION_RECLAMATIONS.some((r) => user?.roles.includes(r));

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ReclamationInstruite>(
    "/reclamations-notes",
    {
      token: accessToken,
      limit: 20,
      params: statut === TOUS ? {} : { statut },
      enabled: !!accessToken,
    },
  );

  return (
    <div>
      <PageHeader
        title="Réclamations"
        description={
          decide
            ? "Réclamations des étudiants sur les notes publiées de votre section. Celles de vos propres cours n'y figurent pas."
            : "Réclamations des étudiants sur les notes publiées. La section décide ; vous suivez."
        }
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Field label="Afficher" htmlFor="filtre-statut">
          <select
            id="filtre-statut"
            value={statut}
            onChange={(e) => {
              setStatut(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            {STATUTS_RECLAMATION.map((s) => (
              <option key={s} value={s}>
                {STATUT_RECLAMATION_LABELS[s]}
              </option>
            ))}
            <option value={TOUS}>Toutes</option>
          </select>
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement des réclamations…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            statut === "DEPOSEE"
              ? "Aucune réclamation à examiner."
              : statut === TOUS
                ? "Aucune réclamation."
                : "Aucune réclamation dans cet état."
          }
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((r) => (
              <li key={r.id}>
                <Link
                  href={`${PAGE_RECLAMATIONS}/${r.id}`}
                  className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
                >
                  <p className="break-words font-medium text-navy">
                    {r.etudiantPrenom} {r.etudiantNom}
                  </p>
                  <p className="mt-1 break-words text-sm text-navy/60">
                    {r.coursTitre} · {r.classeLibelle}
                  </p>
                  <p className="mt-1 text-xs text-navy/60">Déposée le {formatDate(r.deposeeLe)}</p>
                  <div className="mt-2">
                    <StatusBadge {...badgeReclamation(r.statut, decide)} />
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
                  <th className="px-4 py-3 font-medium">Cours</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Déposée le</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.id} className="border-b border-navy/5 last:border-0">
                    <td className="break-words px-4 py-3">
                      <Link
                        href={`${PAGE_RECLAMATIONS}/${r.id}`}
                        className="font-medium text-navy underline-offset-2 hover:underline"
                      >
                        {r.etudiantPrenom} {r.etudiantNom}
                      </Link>
                      <p className="text-xs text-navy/60">{r.matricule ?? "Sans matricule"}</p>
                    </td>
                    <td className="break-words px-4 py-3 text-navy/70">
                      {r.coursTitre}
                      <p className="text-xs text-navy/60">{r.classeLibelle}</p>
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-navy/70 lg:table-cell">
                      {formatDate(r.deposeeLe)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge {...badgeReclamation(r.statut, decide)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="réclamation(s)" />}
        </>
      )}
    </div>
  );
}

export default function ReclamationsNotesPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des réclamations…" />}>
      <ReclamationsListe />
    </Suspense>
  );
}
