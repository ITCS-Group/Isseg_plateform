"use client";

import { useState } from "react";
import Link from "next/link";
import { changedFields, formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  DetailItem,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { messageEcriture } from "@/app/energie/_lib/energie";
import { formatMontant } from "@/app/finance/_lib/engagements";
import { useAuthStore } from "@/lib/auth";
import type { ContenuLigne, LignePlan, PlanPassation, PlanPassationDetail } from "@/lib/types/marches";
import { useCleEnvoi } from "@/lib/useCleEnvoi";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { OuvrirMarche } from "../../_components/OuvrirMarche";
import { LigneForm } from "../../_components/LigneForm";
import { PlanForm, type ContenuPlan } from "../../_components/PlanForm";
import { PAGE_MARCHES, permetNouveauMarche } from "../../_lib/marches";
import { API_PLANS, badgeMarche, gereMarches, PAGE_PLANS } from "../../_lib/plans";

const uniques = (valeurs: string[]) => valeurs.filter((v, i) => valeurs.indexOf(v) === i);

/** Plan d'un exercice et ses marchés prévus. Une ligne se modifie ; l'API n'en retire aucune. */
export default function PlanPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const chemin = `${API_PLANS}/${encodeURIComponent(params.id)}`;
  const plan = useResource<PlanPassationDetail>(chemin, accessToken);
  const lignes = usePaginatedFetch<LignePlan>(`${chemin}/lignes`, {
    token: accessToken,
    limit: 50,
    enabled: !!accessToken,
  });
  const { submitting, error, run, reset } = useSubmit();
  const envoi = useCleEnvoi();
  /** « plan », « nouvelle », ou l'identifiant de la ligne en cours de modification. */
  const [mode, setMode] = useState<string | null>(null);
  const [succes, setSucces] = useState("");
  const p = plan.data;

  if (!p) {
    return (
      <div>
        <BackLink href={PAGE_PLANS} label="Retour aux plans" />
        {plan.status === "error" ? (
          <ErrorState message={plan.error} onRetry={plan.reload} />
        ) : (
          <LoadingState label="Chargement du plan…" />
        )}
      </div>
    );
  }

  const gere = gereMarches(user?.roles ?? []);
  const choix = { types: uniques((lignes.data ?? []).map((l) => l.typeMarche)), modes: uniques((lignes.data ?? []).map((l) => l.modePassation)) };

  function choisir(suivant: string | null) {
    reset();
    setSucces("");
    setMode(suivant);
  }

  function terminer(message: string) {
    setMode(null);
    setSucces(message);
    plan.reload();
    lignes.refetch();
  }

  async function modifierPlan({ intitule, observations }: ContenuPlan) {
    if (!p) return;
    const change = changedFields({ intitule: p.intitule, observations: p.observations }, { intitule, observations });
    if (Object.keys(change).length === 0) return choisir(null);
    const r = await run<PlanPassation>(chemin, "PATCH", { version: p.version, ...change });
    if (r) terminer("Plan modifié.");
  }

  async function ajouter(contenu: ContenuLigne) {
    const r = await run<LignePlan>(`${chemin}/lignes`, "POST", { ...contenu, cleIdempotence: envoi.clePour(contenu) });
    if (r) {
      envoi.oublier();
      return terminer("Marché ajouté au plan.");
    }
    // Une réponse perdue peut cacher un ajout réussi : la liste relue le montre.
    lignes.refetch();
  }

  async function modifierLigne(l: LignePlan, contenu: ContenuLigne) {
    const avant: ContenuLigne = {
      objet: l.objet,
      typeMarche: l.typeMarche,
      modePassation: l.modePassation,
      montantEstime: l.montantEstime,
      dateLancementPrevue: l.dateLancementPrevue,
      dateAttributionPrevue: l.dateAttributionPrevue,
      dateFinPrevue: l.dateFinPrevue,
      observations: l.observations,
    };
    // « 100 » et « 100.00 » sont le même montant.
    const meme = formatMontant(contenu.montantEstime) === formatMontant(l.montantEstime);
    const change = changedFields(avant, { ...contenu, montantEstime: meme ? l.montantEstime : contenu.montantEstime });
    if (Object.keys(change).length === 0) return choisir(null);
    const r = await run<LignePlan>(`${chemin}/lignes/${l.id}`, "PATCH", { version: l.version, ...change });
    if (r) terminer("Marché prévu modifié.");
  }

  return (
    <div>
      <BackLink href={PAGE_PLANS} label="Retour aux plans" />
      <div className="mt-3">
        <PageHeader
          title={p.intitule}
          description={`Exercice ${p.exercice}`}
          action={
            gere &&
            mode !== "plan" && (
              <button
                type="button"
                onClick={() => choisir("plan")}
                disabled={submitting}
                className={SECONDARY_BUTTON_CLASS}
              >
                Modifier le plan
              </button>
            )
          }
        />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {plan.status === "error" && <ErrorState message={plan.error} onRetry={plan.reload} />}

      {mode === "plan" ? (
        <PlanForm
          key={p.version}
          initial={p}
          submitting={submitting}
          error={error}
          onSubmit={modifierPlan}
          onCancel={() => {
            choisir(null);
            // Après un refus de version, la fiche se relit avant une nouvelle modification.
            plan.reload();
          }}
        />
      ) : (
        <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Synthèse du plan">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DetailItem label="Marchés prévus">{p.nombreLignes}</DetailItem>
            <DetailItem label="Montant estimé total">
              <span className="font-semibold">{formatMontant(p.montantEstimeTotal)}</span>
            </DetailItem>
            {p.observations && (
              <div className="sm:col-span-2">
                <DetailItem label="Observations">
                  <span className="whitespace-pre-line">{p.observations}</span>
                </DetailItem>
              </div>
            )}
          </dl>
        </section>
      )}

      <section aria-labelledby="titre-lignes" className="mt-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="titre-lignes" className="text-base font-semibold text-navy">
            Marchés prévus
          </h2>
          {gere && mode !== "nouvelle" && (
            <button
              type="button"
              onClick={() => choisir("nouvelle")}
              disabled={submitting}
              className={PRIMARY_BUTTON_CLASS}
            >
              Ajouter un marché prévu
            </button>
          )}
        </div>
        {mode === "nouvelle" && (
          <LigneForm
            {...choix}
            submitting={submitting}
            error={messageEcriture(error, envoi.protege())}
            onSubmit={ajouter}
            onCancel={() => choisir(null)}
          />
        )}
        {lignes.status === "loading" && <LoadingState label="Chargement des marchés prévus…" />}
        {lignes.status === "error" && <ErrorState message={lignes.error} onRetry={lignes.refetch} />}
        {lignes.status === "ready" && lignes.data?.length === 0 && (
          <EmptyState message="Aucun marché prévu dans ce plan." />
        )}
        {lignes.status === "ready" && lignes.data && lignes.data.length > 0 && (
          <>
            <ol className="mt-4 space-y-3">
              {lignes.data.map((l) => (
                <li key={l.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words font-medium text-navy">
                          {l.numeroLigne}. {l.objet}
                        </span>
                        {l.marche && <StatusBadge {...badgeMarche(l.marche.statut)} />}
                      </p>
                      <p className="mt-1 text-sm font-medium tabular-nums text-navy">{formatMontant(l.montantEstime)}</p>
                      <p className="mt-1 break-words text-xs text-navy/60">
                        {l.typeMarche} · {l.modePassation}
                      </p>
                      <p className="mt-1 text-xs text-navy/60">
                        {[
                          l.dateLancementPrevue && `Lancement ${formatDate(l.dateLancementPrevue)}`,
                          l.dateAttributionPrevue && `Attribution ${formatDate(l.dateAttributionPrevue)}`,
                          l.dateFinPrevue && `Fin ${formatDate(l.dateFinPrevue)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Aucune date prévue"}
                      </p>
                      {l.marche && (
                        <Link
                          href={`${PAGE_MARCHES}/${l.marche.id}`}
                          className="mt-1 inline-block text-sm text-navy underline underline-offset-2"
                        >
                          Voir le marché
                        </Link>
                      )}
                      {l.observations && (
                        <p className="mt-1 whitespace-pre-line break-words text-sm text-navy/70">{l.observations}</p>
                      )}
                    </div>
                    {gere && mode !== l.id && (
                      <button
                        type="button"
                        onClick={() => choisir(l.id)}
                        disabled={submitting}
                        aria-label={`Modifier le marché prévu ${l.numeroLigne}`}
                        className={`${SECONDARY_BUTTON_CLASS} shrink-0`}
                      >
                        Modifier
                      </button>
                    )}
                  </div>
                  {gere && mode !== l.id && permetNouveauMarche(l.marche?.statut) && (
                    <OuvrirMarche ligne={l} onRefresh={lignes.refetch} />
                  )}
                  {mode === l.id && (
                    <LigneForm
                      key={l.version}
                      initial={l}
                      {...choix}
                      submitting={submitting}
                      error={error}
                      onSubmit={(contenu) => modifierLigne(l, contenu)}
                      onCancel={() => {
                        choisir(null);
                        lignes.refetch();
                      }}
                    />
                  )}
                </li>
              ))}
            </ol>
            {lignes.meta && (
              <PaginationBar meta={lignes.meta} onPageChange={lignes.setPage} itemLabel="marché(s) prévu(s)" />
            )}
          </>
        )}
      </section>
    </div>
  );
}
