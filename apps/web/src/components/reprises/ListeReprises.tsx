"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { RepriseLigne } from "@/lib/types/abandons";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { badgeReprise, CIRCUIT_REPRISE, ROLES_SUIVI_REPRISES } from "./reprises";

const VUES: Record<string, string> = {
  EN_COURS: "Toutes les demandes en cours",
  TERMINE: "Demandes terminées",
  ANNULE: "Demandes retirées",
};

/** Demandes d'une vue : `""` pour celles qui attendent le compte, sinon un statut (rôles de suivi). */
export function RepriseCartes({ vue, adresse }: { vue: string; adresse: (r: RepriseLigne) => string }) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<RepriseLigne>(
    vue ? "/circuits/instances" : "/circuits/a-traiter",
    {
      token: accessToken,
      params: { circuit: CIRCUIT_REPRISE, ...(vue && { statut: vue }) },
      enabled: !!accessToken,
    },
  );
  if (status === "loading") return <LoadingState label="Chargement des demandes…" />;
  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!data?.length) {
    return <EmptyState message={vue ? "Aucune demande dans cet état." : "Aucune demande n'attend votre action."} />;
  }
  return (
    <>
      <ul className="mt-4 space-y-3">
        {data.map((r) => (
          <li key={r.id}>
            <Link
              href={adresse(r)}
              className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="min-w-0">
                <span className="block break-words font-medium text-navy">{r.objet}</span>
                <span className="mt-1 block break-words text-sm text-navy/60">
                  {r.etapeCourante
                    ? `${r.etapeCourante.libelle}${r.echeance ? `, avant le ${formatDate(r.echeance)}` : ""}`
                    : `Déposée le ${formatDate(r.createdAt)}`}
                </span>
              </span>
              <span className="flex-shrink-0">
                <StatusBadge {...badgeReprise(r)} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="demande(s)" />}
    </>
  );
}

/** Demandes de reprise après abandon, pour les services qui les instruisent. */
export function ListeReprises({ base }: { base: string }) {
  const { user } = useAuthStore();
  const suivi = ROLES_SUIVI_REPRISES.some((r) => user?.roles.includes(r));
  const [vue, setVue] = useState("");
  return (
    <div>
      <PageHeader
        title="Reprises de cours"
        description="Demandes d'étudiants qui veulent reprendre après un abandon."
      />
      {suivi && (
        <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
          <Field label="Afficher" htmlFor="filtre-vue">
            <select id="filtre-vue" value={vue} onChange={(e) => setVue(e.target.value)} className={INPUT_CLASS}>
              <option value="">À traiter par vous</option>
              {Object.entries(VUES).map(([valeur, libelle]) => (
                <option key={valeur} value={valeur}>
                  {libelle}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
      {/* `key` : un changement de vue repart de la première page. */}
      <RepriseCartes key={vue} vue={vue} adresse={(r) => `${base}/${r.id}`} />
    </div>
  );
}
