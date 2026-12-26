"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, LinkButton, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { Local } from "@/lib/types/locaux";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { LocalBadges } from "../_components/LocalBadges";
import { API_LOCAUX, TYPE_LOCAL_LABELS, TYPES_LOCAL } from "../_lib/locaux";
import { LIST_PAGE_SIZE, REFERENTIELS_ROUTES } from "../_lib/referentiels";
import { Formulaire } from "@/components/formulaire/Formulaire";

const ETATS: Record<string, { label: string; params: Record<string, string> }> = {
  actifs: { label: "En service", params: { actif: "true" } },
  chantier: { label: "En travaux", params: { enChantier: "true" } },
  desactives: { label: "Désactivés", params: { actif: "false" } },
  tous: { label: "Tous", params: {} },
};

/** Locaux de l'institut — GET /locaux (paginé, rangé par bâtiment puis par code). */
export default function LocauxPage() {
  const { accessToken } = useAuthStore();
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [etat, setEtat] = useState("actifs");

  const params: Record<string, string> = { ...ETATS[etat].params };
  if (q) params.q = q;
  if (type) params.type = type;
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Local>(API_LOCAUX, {
    token: accessToken,
    limit: LIST_PAGE_SIZE,
    params,
    enabled: !!accessToken,
  });
  const base = REFERENTIELS_ROUTES.locaux;

  /** Tout changement de filtre revient à la première page. */
  function filtrer(appliquer: () => void) {
    appliquer();
    setPage(1);
  }

  function rechercher(e: FormEvent) {
    e.preventDefault();
    filtrer(() => setQ(saisie.trim()));
  }

  return (
    <div>
      <PageHeader
        title="Locaux"
        description="Salles, bureaux et autres pièces, utilisés pour les demandes de travaux et les groupes électrogènes."
        action={
          <LinkButton href={`${base}/nouveau`}>
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            Nouveau local
          </LinkButton>
        }
      />
      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Code, libellé ou bâtiment" htmlFor="q">
              <input
                id="q"
                type="search"
                maxLength={100}
                value={saisie}
                onChange={(e) => setSaisie(e.target.value)}
                placeholder="Ex. B1-S101, amphi…"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </Formulaire>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Type" htmlFor="filtre-type">
            <select
              id="filtre-type"
              value={type}
              onChange={(e) => filtrer(() => setType(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Tous les types</option>
              {TYPES_LOCAL.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LOCAL_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="État" htmlFor="filtre-etat">
            <select
              id="filtre-etat"
              value={etat}
              onChange={(e) => filtrer(() => setEtat(e.target.value))}
              className={INPUT_CLASS}
            >
              {Object.entries(ETATS).map(([cle, { label }]) => (
                <option key={cle} value={cle}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des locaux…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={q || type || etat !== "actifs" ? "Aucun local ne correspond." : "Aucun local n'est encore enregistré."}
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-navy/5 rounded-2xl border border-navy/10 bg-white">
            {data.map((l) => (
              <li key={l.id}>
                <Link
                  href={`${base}/${l.id}`}
                  className="flex flex-col gap-2 p-4 transition-colors hover:bg-page sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block break-words font-medium text-navy">
                      <span className="font-mono text-sm">{l.code}</span> {l.libelle}
                    </span>
                    <span className="mt-1 block break-words text-sm text-navy/60">
                      {l.batiment} · {TYPE_LOCAL_LABELS[l.type]}
                      {l.capacite !== null && ` · ${l.capacite} place(s)`}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-wrap gap-2">
                    <LocalBadges local={l} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="local(aux)" />}
        </>
      )}
    </div>
  );
}
