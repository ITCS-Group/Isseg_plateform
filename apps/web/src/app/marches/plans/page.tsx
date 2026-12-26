"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { PlanPassation } from "@/lib/types/marches";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { PlanForm, type ContenuPlan } from "../_components/PlanForm";
import { API_PLANS, gereMarches, PAGE_PLANS } from "../_lib/plans";

/** Plans de passation, un par exercice — GET /plans-passation. */
export default function PlansPage() {
  const { accessToken, user } = useAuthStore();
  const router = useRouter();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<PlanPassation>(API_PLANS, {
    token: accessToken,
    limit: 20,
    enabled: !!accessToken,
  });
  const creation = useSubmit();
  const [ouvert, setOuvert] = useState(false);
  const gere = gereMarches(user?.roles ?? []);

  async function creer({ observations, ...contenu }: ContenuPlan) {
    const plan = await creation.run<PlanPassation>(API_PLANS, "POST", {
      ...contenu,
      observations: observations ?? undefined,
    });
    if (plan) router.push(`${PAGE_PLANS}/${plan.id}`);
  }

  return (
    <div>
      <PageHeader
        title="Plans de passation"
        description="Les marchés prévus pour chaque année de budget."
        action={
          gere &&
          !ouvert && (
            <button type="button" onClick={() => setOuvert(true)} className={PRIMARY_BUTTON_CLASS}>
              Nouveau plan
            </button>
          )
        }
      />
      {ouvert && (
        <PlanForm
          submitting={creation.submitting}
          error={creation.error}
          onSubmit={creer}
          onCancel={() => {
            creation.reset();
            setOuvert(false);
          }}
        />
      )}
      {status === "loading" && <LoadingState label="Chargement des plans…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Aucun plan de passation." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((p) => (
              <li key={p.id}>
                <Link
                  href={`${PAGE_PLANS}/${p.id}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30"
                >
                  <span className="min-w-0">
                    <span className="block text-xs text-navy/60">Exercice {p.exercice}</span>
                    <span className="mt-1 block break-words font-medium text-navy">{p.intitule}</span>
                  </span>
                  <ArrowRight size={16} strokeWidth={1.75} className="shrink-0 text-navy/50" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="plan(s)" />}
        </>
      )}
    </div>
  );
}
