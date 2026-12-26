"use client";

import { useState } from "react";
import Link from "next/link";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import type { PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, LinkButton, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { LocalPicker } from "@/components/LocalPicker";
import { useAuthStore } from "@/lib/auth";
import type { DemandeTravaux } from "@/lib/types/travaux";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import {
  API_TRAVAUX,
  BADGE_URGENT,
  badgeTravaux,
  CORPS_METIER,
  CORPS_METIER_LABELS,
  lieuTravaux,
  litTravaux,
  PAGE_TRAVAUX,
  STATUTS_TRAVAUX,
} from "./_lib/travaux";

/** Demandes de travaux — GET /demandes-travaux (paginé) : toutes, ou celles du compte. */
export default function TravauxPage() {
  const { accessToken, user } = useAuthStore();
  const toutes = litTravaux(user?.roles ?? []);
  const [filtres, setFiltres] = useState({ statut: "", corpsMetier: "", urgent: "" });
  const [local, setLocal] = useState<PickerOption | null>(null);

  const params: Record<string, string> = Object.fromEntries(Object.entries(filtres).filter(([, v]) => v));
  if (local) params.localId = local.id;
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<DemandeTravaux>(API_TRAVAUX, {
    token: accessToken,
    limit: 20,
    params,
    enabled: !!accessToken,
  });
  const filtre = Object.keys(params).length > 0;

  /** Tout changement de filtre revient à la première page. */
  const filtrer = (champ: keyof typeof filtres) => ({
    value: filtres[champ],
    onChange: (e: { target: { value: string } }) => {
      setFiltres({ ...filtres, [champ]: e.target.value });
      setPage(1);
    },
    className: INPUT_CLASS,
  });

  return (
    <div>
      <PageHeader
        title={toutes ? "Demandes de travaux" : "Mes signalements"}
        description={
          toutes
            ? "Du signalement à la clôture des interventions dans les bâtiments."
            : "Suivez les problèmes que vous avez signalés dans les bâtiments."
        }
        action={<LinkButton href={`${PAGE_TRAVAUX}/nouveau`}>Signaler un problème</LinkButton>}
      />

      <div className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 lg:grid-cols-3">
        <Field label="Avancement" htmlFor="filtre-statut">
          <select id="filtre-statut" {...filtrer("statut")}>
            <option value="">Toutes les demandes</option>
            {STATUTS_TRAVAUX.map((s) => (
              <option key={s} value={s}>
                {badgeTravaux(s).label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Corps de métier" htmlFor="filtre-corps">
          <select id="filtre-corps" {...filtrer("corpsMetier")}>
            <option value="">Tous</option>
            {CORPS_METIER.map((c) => (
              <option key={c} value={c}>
                {CORPS_METIER_LABELS[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Urgence" htmlFor="filtre-urgent">
          <select id="filtre-urgent" {...filtrer("urgent")}>
            <option value="">Urgentes ou non</option>
            <option value="true">Urgentes</option>
            <option value="false">Non urgentes</option>
          </select>
        </Field>
        {toutes && (
          <div className="min-w-0 lg:col-span-3">
            <Field label="Local" htmlFor="filtre-local">
              <LocalPicker
                id="filtre-local"
                value={local}
                onChange={(l) => {
                  setLocal(l);
                  setPage(1);
                }}
                emptyLabel="Tous les locaux"
              />
            </Field>
          </div>
        )}
      </div>

      {status === "loading" && <LoadingState label="Chargement des demandes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            filtre
              ? "Aucune demande ne correspond."
              : toutes
                ? "Aucune demande de travaux."
                : "Vous n'avez rien signalé pour le moment."
          }
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((d) => (
              <li key={d.id}>
                <Link
                  href={`${PAGE_TRAVAUX}/${d.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="line-clamp-2 break-words font-medium text-navy">{d.description}</span>
                    <span className="mt-1 block break-words text-sm text-navy/70">{lieuTravaux(d)}</span>
                    <span className="mt-1 block text-xs text-navy/60">
                      {CORPS_METIER_LABELS[d.corpsMetier]} · Signalée le {formatDate(d.createdAt)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap gap-2">
                    {d.urgent && <StatusBadge {...BADGE_URGENT} />}
                    <StatusBadge {...badgeTravaux(d.statut)} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="demande(s)" />}
        </>
      )}
    </div>
  );
}
