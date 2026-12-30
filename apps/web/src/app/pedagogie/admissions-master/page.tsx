"use client";

import Link from "next/link";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { LinkButton, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { BADGE_FAVORABLE, BADGE_NEUTRE } from "@/components/diplomes/signataire";
import { useAuthStore } from "@/lib/auth";
import type { CampagneAdmission } from "@/lib/types/admission-master";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import {
  API_ADMISSIONS,
  depotsClos,
  PAGE_ADMISSIONS,
  pageCampagne,
  ROLES_GESTION_ADMISSION,
} from "../_lib/admission-master";

/** Campagnes d'admission en master, les plus récentes d'abord — GET /admissions-master/campagnes. */
export default function AdmissionsMasterPage() {
  const { accessToken, user } = useAuthStore();
  const gestion = ROLES_GESTION_ADMISSION.some((r) => user?.roles.includes(r));
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<CampagneAdmission>(
    `${API_ADMISSIONS}/campagnes`,
    { token: accessToken, limit: 20, enabled: !!accessToken },
  );

  return (
    <div>
      <PageHeader
        title="Admission en master"
        description="Une campagne par programme et par année : dossiers, notes des tests et décisions."
        action={gestion && <LinkButton href={`${PAGE_ADMISSIONS}/nouvelle`}>Ouvrir une campagne</LinkButton>}
      />
      {status === "loading" && <LoadingState label="Chargement des campagnes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            gestion
              ? "Aucune campagne. Ouvrez-en une pour enregistrer des candidatures."
              : "Aucune campagne d'admission pour l'instant."
          }
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {data.map((c) => (
              <li key={c.id} className="min-w-0">
                <Link
                  href={pageCampagne(c.id)}
                  className="block h-full rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words font-medium text-navy">{c.filiereNom}</span>
                    {depotsClos(c.dateLimite) ? (
                      <StatusBadge label="Dépôts clos" className={BADGE_NEUTRE} />
                    ) : (
                      <StatusBadge label="Dépôts ouverts" className={BADGE_FAVORABLE} />
                    )}
                  </span>
                  <span className="mt-1 block text-sm text-navy/60">
                    {c.anneeLibelle} · {c.places} place(s) · dépôts jusqu&rsquo;au {formatDate(c.dateLimite)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="campagne(s)" />}
        </>
      )}
    </div>
  );
}
