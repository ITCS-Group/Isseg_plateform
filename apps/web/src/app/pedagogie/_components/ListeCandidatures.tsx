"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { useAuthStore } from "@/lib/auth";
import type { CampagneAdmissionDetail, Candidature } from "@/lib/types/admission-master";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import {
  API_ADMISSIONS,
  badgeCandidature,
  formatNote,
  pageCandidature,
  STATUT_CANDIDATURE_LABELS,
  STATUTS_CANDIDATURE,
} from "../_lib/admission-master";

/** Candidatures d'une campagne, par nom ou par moyenne — GET /admissions-master/campagnes/:id/candidatures. */
export function ListeCandidatures({ campagne }: { campagne: CampagneAdmissionDetail }) {
  const { accessToken } = useAuthStore();
  const [statut, setStatut] = useState("");
  const [tri, setTri] = useState("nom");
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const toutes = Object.values(campagne.compteurs).reduce((somme, n) => somme + n, 0);

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Candidature>(
    `${API_ADMISSIONS}/campagnes/${campagne.id}/candidatures`,
    {
      token: accessToken,
      limit: 20,
      params: { tri, ...(statut && { statut }), ...(q && { q }) },
      enabled: !!accessToken,
    },
  );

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
    <section aria-labelledby="titre-candidatures" className="mt-6">
      <h2 id="titre-candidatures" className="text-base font-semibold text-navy">
        Candidatures
      </h2>
      <Formulaire
        onSubmit={rechercher}
        role="search"
        className="mt-3 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]"
      >
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end md:col-span-2 lg:col-span-1">
          <div className="min-w-0 flex-1">
            <Field label="Nom ou prénom" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie}
                onChange={(e) => {
                  setSaisie(e.target.value);
                  if (e.target.value === "" && q) filtrer(() => setQ(""));
                }}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={SECONDARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </div>
        <Field label="Afficher" htmlFor="filtre-statut">
          <select
            id="filtre-statut"
            value={statut}
            onChange={(e) => filtrer(() => setStatut(e.target.value))}
            className={INPUT_CLASS}
          >
            <option value="">Toutes ({toutes})</option>
            {STATUTS_CANDIDATURE.map((s) => (
              <option key={s} value={s}>
                {STATUT_CANDIDATURE_LABELS[s]} ({campagne.compteurs[s] ?? 0})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Classer par" htmlFor="tri">
          <select
            id="tri"
            value={tri}
            onChange={(e) => filtrer(() => setTri(e.target.value))}
            className={INPUT_CLASS}
          >
            <option value="nom">Nom</option>
            <option value="moyenne">Moyenne, la meilleure d&rsquo;abord</option>
          </select>
        </Field>
      </Formulaire>

      {status === "loading" && <LoadingState label="Chargement des candidatures…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            q
              ? "Aucune candidature ne correspond à cette recherche."
              : statut
                ? "Aucune candidature dans cet état."
                : "Aucune candidature enregistrée."
          }
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-navy/5 rounded-2xl border border-navy/10 bg-white">
            {data.map((c) => (
              <li key={c.id}>
                <Link
                  href={pageCandidature(c.id)}
                  className="flex flex-col gap-2 p-4 hover:bg-page sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-medium text-navy">
                      {c.nom} {c.prenom}
                    </span>
                    <span className="block text-xs text-navy/60">Enregistrée le {formatDate(c.createdAt)}</span>
                  </span>
                  <span className="flex flex-shrink-0 flex-wrap items-center gap-3">
                    <span className="text-sm text-navy/70">
                      {c.moyenne === null ? "Pas encore de moyenne" : `${formatNote(c.moyenne)} / 10`}
                    </span>
                    <StatusBadge {...badgeCandidature(c.statut)} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="candidature(s)" />}
        </>
      )}
    </section>
  );
}
