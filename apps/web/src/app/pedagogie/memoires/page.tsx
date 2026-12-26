"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { MemoireSuivi } from "@/lib/types/memoires";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import {
  badgeSuivi,
  PAGE_MEMOIRES,
  ROLES_GESTION_MEMOIRES,
  STATUT_MEMOIRE_LABELS,
  STATUTS_MEMOIRE,
} from "../_lib/memoires";
import { Formulaire } from "@/components/formulaire/Formulaire";

const TOUS = "TOUS";
/** Miroir de la limite basse de ListMemoiresQueryDto (API). */
const RECHERCHE_MIN = 2;

/** Mémoires suivis par le compte — GET /memoires, les plus récents d'abord. */
function MemoiresListe() {
  const { accessToken, user } = useAuthStore();
  const gestion = ROLES_GESTION_MEMOIRES.some((r) => user?.roles.includes(r));
  const statutUrl = useSearchParams().get("statut") ?? "";
  const connu = statutUrl === TOUS || STATUTS_MEMOIRE.some((s) => s === statutUrl);
  const [statut, setStatut] = useState(connu ? statutUrl : gestion ? "PROPOSE" : TOUS);
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");

  const params: Record<string, string> = {};
  if (q) params.q = q;
  if (statut !== TOUS) params.statut = statut;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<MemoireSuivi>("/memoires", {
    token: accessToken,
    limit: 20,
    params,
    enabled: !!accessToken,
  });

  /** Tout changement de filtre revient à la première page. */
  function filtrer(appliquer: () => void) {
    appliquer();
    setPage(1);
  }

  function rechercher(e: FormEvent) {
    e.preventDefault();
    if (saisie.trim().length >= RECHERCHE_MIN) filtrer(() => setQ(saisie.trim()));
  }

  return (
    <div>
      <PageHeader
        title="Mémoires"
        description={
          gestion
            ? "Mémoires de fin d'études : sujets à valider, encadrement et avancement."
            : "Avancement des mémoires de fin d'études que vous pouvez consulter."
        }
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Sujet" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                minLength={RECHERCHE_MIN}
                maxLength={100}
                value={saisie}
                onChange={(e) => {
                  setSaisie(e.target.value);
                  if (e.target.value === "" && q) filtrer(() => setQ(""));
                }}
                placeholder="Une partie du sujet"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </Formulaire>
        <div className="mt-3 min-w-0 md:w-1/2">
          <Field label="Afficher" htmlFor="filtre-statut">
            <select
              id="filtre-statut"
              value={statut}
              onChange={(e) => filtrer(() => setStatut(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value={TOUS}>Tous les mémoires</option>
              {STATUTS_MEMOIRE.map((s) => (
                <option key={s} value={s}>
                  {STATUT_MEMOIRE_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des mémoires…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            q
              ? "Aucun mémoire ne correspond à cette recherche."
              : statut === "PROPOSE"
                ? "Aucun sujet à examiner."
                : statut === TOUS
                  ? "Aucun mémoire pour l'instant."
                  : "Aucun mémoire dans cet état."
          }
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((m) => (
              <li key={m.id}>
                <Link
                  href={`${PAGE_MEMOIRES}/${m.id}`}
                  className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
                >
                  <p className="break-words font-medium text-navy">{m.sujet}</p>
                  <p className="mt-1 break-words text-sm text-navy/60">
                    {m.etudiant.prenom} {m.etudiant.nom} · {m.filiere}
                  </p>
                  <p className="mt-1 text-xs text-navy/60">Proposé le {formatDate(m.creeLe)}</p>
                  <div className="mt-2">
                    <StatusBadge {...badgeSuivi(m.statut, gestion)} />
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
                  <th className="px-4 py-3 font-medium">Sujet</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Étudiant</th>
                  <th className="hidden px-4 py-3 font-medium xl:table-cell">Encadrant</th>
                  <th className="px-4 py-3 font-medium">État</th>
                </tr>
              </thead>
              <tbody>
                {data.map((m) => (
                  <tr key={m.id} className="border-b border-navy/5 last:border-0">
                    <td className="break-words px-4 py-3">
                      <Link
                        href={`${PAGE_MEMOIRES}/${m.id}`}
                        className="font-medium text-navy underline-offset-2 hover:underline"
                      >
                        {m.sujet}
                      </Link>
                      <p className="text-xs text-navy/60 lg:hidden">
                        {m.etudiant.prenom} {m.etudiant.nom}
                      </p>
                      <p className="text-xs text-navy/60">Proposé le {formatDate(m.creeLe)}</p>
                    </td>
                    <td className="hidden break-words px-4 py-3 text-navy/70 lg:table-cell">
                      {m.etudiant.prenom} {m.etudiant.nom}
                      <p className="text-xs text-navy/60">{m.filiere}</p>
                    </td>
                    <td className="hidden break-words px-4 py-3 text-navy/70 xl:table-cell">
                      {m.encadrant ? `${m.encadrant.prenom} ${m.encadrant.nom}` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge {...badgeSuivi(m.statut, gestion)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="mémoire(s)" />}
        </>
      )}
    </div>
  );
}

export default function MemoiresPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des mémoires…" />}>
      <MemoiresListe />
    </Suspense>
  );
}
