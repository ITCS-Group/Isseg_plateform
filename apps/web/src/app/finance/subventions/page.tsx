"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { SuiviExercice } from "@/lib/types/subventions";
import { RetardsSubventions } from "../_components/RetardsSubventions";
import { TrimestreCarte } from "../_components/TrimestreCarte";
import { formatMontant } from "../_lib/engagements";
import {
  API_SUBVENTIONS,
  direEcart,
  EXERCICE_MAX,
  EXERCICE_MIN,
  gereSubventions,
  PAGE_SUBVENTIONS,
} from "../_lib/subventions";

/** Attendu, reçu et écart des quatre trimestres d'un exercice — GET /subventions-trimestrielles/suivi. */
function Suivi() {
  const { accessToken, user } = useAuthStore();
  const router = useRouter();
  const demande = Number(useSearchParams().get("exercice"));
  const exercice =
    Number.isInteger(demande) && demande >= EXERCICE_MIN && demande <= EXERCICE_MAX
      ? demande
      : new Date().getFullYear();
  const { data, status, error, reload } = useResource<SuiviExercice>(
    `${API_SUBVENTIONS}/suivi?exercice=${exercice}`,
    accessToken,
  );
  const gere = gereSubventions(user?.roles ?? []);
  const suivi = data?.exercice === exercice ? data : null;
  const ecart = suivi && direEcart(suivi.totalEcart);
  const aller = (annee: number) => router.replace(`${PAGE_SUBVENTIONS}?exercice=${annee}`);

  return (
    <div>
      <PageHeader
        title="Subventions de l'État"
        description="Ce qui est attendu chaque trimestre, ce qui est reçu, ce qui manque."
      />
      <RetardsSubventions gere={gere} />

      <div className="mt-6 flex items-center justify-between gap-2 sm:justify-start">
        <button
          type="button"
          onClick={() => aller(exercice - 1)}
          disabled={exercice <= EXERCICE_MIN}
          aria-label="Exercice précédent"
          className={SECONDARY_BUTTON_CLASS}
        >
          <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
        </button>
        <h2 className="px-2 text-base font-semibold text-navy" aria-live="polite">
          Exercice {exercice}
        </h2>
        <button
          type="button"
          onClick={() => aller(exercice + 1)}
          disabled={exercice >= EXERCICE_MAX}
          aria-label="Exercice suivant"
          className={SECONDARY_BUTTON_CLASS}
        >
          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {!suivi && status !== "error" && <LoadingState label="Chargement de l'exercice…" />}
      {suivi && ecart && (
        <>
          <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Totaux de l'exercice">
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <DetailItem label="Attendu">{formatMontant(suivi.totalAttendu)}</DetailItem>
              <DetailItem label="Reçu">{formatMontant(suivi.totalRecu)}</DetailItem>
              <DetailItem label={ecart.label}>
                <span className="font-semibold">{ecart.montant}</span>
              </DetailItem>
            </dl>
          </section>
          <ul className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {suivi.trimestres.map((t) => (
              <TrimestreCarte
                key={`${exercice}-${t.trimestre}`}
                exercice={exercice}
                trimestre={t.trimestre}
                subvention={t.subvention}
                gere={gere}
                onSaisi={reload}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export default function SubventionsPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des subventions…" />}>
      <Suivi />
    </Suspense>
  );
}
