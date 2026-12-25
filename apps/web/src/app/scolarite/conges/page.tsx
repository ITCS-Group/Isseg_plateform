"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { CongeScolarite } from "@/lib/types/conges-scolarite";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  LinkButton,
  PRIMARY_BUTTON_CLASS,
  StatusBadge,
} from "@/app/bibliotheque/_components/ui";
import { libelleMotif, periodeConge } from "@/app/etudiant/_lib/conges";
import { CONGE_SCOLARITE_BADGES, peutSaisirConges, STATUTS_CONGE } from "../_lib/conges";

/**
 * Demandes de congé académique — GET /conges-academiques (paginé). Le
 * statut initial vient de l'URL (`?statut=`), posé par le tableau de bord.
 */
function CongesListe() {
  const { accessToken, user } = useAuthStore();
  const statutUrl = useSearchParams().get("statut") ?? "";
  const [statut, setStatut] = useState(STATUTS_CONGE.some((s) => s === statutUrl) ? statutUrl : "");
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");

  const params: Record<string, string> = {};
  if (statut) params.statut = statut;
  if (q) params.q = q;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<CongeScolarite>(
    "/conges-academiques",
    { token: accessToken, limit: 20, params, enabled: !!accessToken },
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
    <div>
      <PageHeader
        title="Congés académiques"
        description="Demandes constituées par la Scolarité, décidées par la direction."
        action={
          peutSaisirConges(user?.roles ?? []) && (
            <LinkButton href="/scolarite/conges/nouveau">Nouvelle demande</LinkButton>
          )
        }
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <form onSubmit={rechercher} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Étudiant" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie}
                onChange={(e) => {
                  setSaisie(e.target.value);
                  if (e.target.value === "" && q) filtrer(() => setQ(""));
                }}
                placeholder="Nom, prénom ou matricule"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </form>
        <div className="mt-3">
          <Field label="Statut" htmlFor="filtre-statut">
            <select
              id="filtre-statut"
              value={statut}
              onChange={(e) => filtrer(() => setStatut(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Tous</option>
              {STATUTS_CONGE.map((s) => (
                <option key={s} value={s}>
                  {CONGE_SCOLARITE_BADGES[s].label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des demandes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message="Aucune demande ne correspond à ces critères." />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/scolarite/conges/${s.id}`}
                  className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
                >
                  <p className="break-words font-medium text-navy">
                    {s.etudiant.prenom} {s.etudiant.nom}
                  </p>
                  <p className="mt-1 break-words text-sm text-navy/60">
                    {libelleMotif(s.motif)}. {periodeConge(s)}
                  </p>
                  <p className="mt-1 text-xs text-navy/60">
                    {s.etudiant.matricule ?? "Sans matricule"} · Créée le {formatDate(s.createdAt)}
                  </p>
                  <div className="mt-2">
                    <StatusBadge {...CONGE_SCOLARITE_BADGES[s.statut]} />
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
                  <th className="px-4 py-3 font-medium">Étudiant</th>
                  <th className="px-4 py-3 font-medium">Congé</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Créée le</th>
                  <th className="px-4 py-3 font-medium">État</th>
                </tr>
              </thead>
              <tbody>
                {data.map((s) => (
                  <tr key={s.id} className="border-b border-navy/5 last:border-0">
                    <td className="px-4 py-3">
                      <Link
                        href={`/scolarite/conges/${s.id}`}
                        className="font-medium text-navy underline-offset-2 hover:underline"
                      >
                        {s.etudiant.prenom} {s.etudiant.nom}
                      </Link>
                      <p className="text-xs text-navy/60">{s.etudiant.matricule ?? "Sans matricule"}</p>
                    </td>
                    <td className="px-4 py-3 text-navy/70">
                      {libelleMotif(s.motif)}
                      <p className="text-xs text-navy/60">{periodeConge(s)}</p>
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-navy/70 lg:table-cell">
                      {formatDate(s.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge {...CONGE_SCOLARITE_BADGES[s.statut]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="demande(s)" />}
        </>
      )}
    </div>
  );
}

export default function CongesScolaritePage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des demandes…" />}>
      <CongesListe />
    </Suspense>
  );
}
