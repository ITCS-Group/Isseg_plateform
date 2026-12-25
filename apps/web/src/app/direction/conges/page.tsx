"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { CongeScolarite, InstanceATraiter, StatutCongeScolarite } from "@/lib/types/conges-scolarite";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { CongesTable } from "@/app/scolarite/_components/CongesTable";
import { CONGE_SCOLARITE_BADGES, STATUTS_CONGE } from "@/app/scolarite/_lib/conges";
import { CIRCUIT_CONGE, VUE_A_DECIDER } from "../_lib/conges";

/** Un brouillon appartient encore à la Scolarité : il n'est pas proposé ici. */
const STATUTS = STATUTS_CONGE.filter((s) => s !== "BROUILLON");

/** Demandes qui attendent la direction — GET /circuits/a-traiter, échéance la plus proche d'abord. */
function CongesADecider() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<InstanceATraiter>("/circuits/a-traiter", {
    token: accessToken,
    limit: 20,
    params: { circuit: CIRCUIT_CONGE },
    enabled: !!accessToken,
  });

  if (status === "loading") return <LoadingState label="Chargement des demandes…" />;
  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!data?.length) return <EmptyState message="Aucune demande n'attend votre décision." />;
  return (
    <>
      <ul className="mt-4 space-y-3">
        {data.map((i) => (
          <li key={i.id}>
            <Link
              href={`/direction/conges/${i.entityId}`}
              className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="min-w-0">
                <span className="block break-words font-medium text-navy">{i.objet}</span>
                {i.echeance && (
                  <span className="mt-1 block text-sm text-navy/60">
                    Réponse attendue avant le {formatDate(i.echeance)}
                  </span>
                )}
              </span>
              <span className="flex-shrink-0">
                {i.enRetard ? (
                  <StatusBadge label="En retard" className="bg-status-red/10 text-status-red" />
                ) : (
                  <StatusBadge label="À décider" className={CONGE_SCOLARITE_BADGES.EN_INSTRUCTION.className} />
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="demande(s)" />}
    </>
  );
}

/** Demandes d'un statut — GET /conges-academiques (paginé). */
function CongesParStatut({ statut }: { statut: StatutCongeScolarite }) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<CongeScolarite>("/conges-academiques", {
    token: accessToken,
    limit: 20,
    params: { statut },
    enabled: !!accessToken,
  });

  if (status === "loading") return <LoadingState label="Chargement des demandes…" />;
  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!data?.length) return <EmptyState message="Aucune demande dans cet état." />;
  return (
    <>
      <CongesTable conges={data} base="/direction/conges" />
      {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="demande(s)" />}
    </>
  );
}

function CongesListe() {
  const statutUrl = useSearchParams().get("statut");
  const [statut, setStatut] = useState<StatutCongeScolarite | null>(STATUTS.find((s) => s === statutUrl) ?? null);

  return (
    <div>
      <PageHeader
        title="Congés académiques"
        description="Demandes constituées par la Scolarité, qui donne son avis avant votre décision."
      />
      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Field label="Afficher" htmlFor="filtre-statut">
          <select
            id="filtre-statut"
            value={statut ?? VUE_A_DECIDER}
            onChange={(e) => setStatut(STATUTS.find((s) => s === e.target.value) ?? null)}
            className={INPUT_CLASS}
          >
            <option value={VUE_A_DECIDER}>À décider</option>
            {STATUTS.map((s) => (
              <option key={s} value={s}>
                {CONGE_SCOLARITE_BADGES[s].label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {/* `key` : un changement de statut repart de la première page. */}
      {statut ? <CongesParStatut key={statut} statut={statut} /> : <CongesADecider />}
    </div>
  );
}

export default function CongesDirectionPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des demandes…" />}>
      <CongesListe />
    </Suspense>
  );
}
