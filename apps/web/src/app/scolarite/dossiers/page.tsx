"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { DossierListItem } from "@/lib/types/inscriptions";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { INPUT_CLASS, LinkButton, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { AnneeSelect } from "../_components/AnneeSelect";
import { StatutDossierBadge } from "../_components/StatutDossierBadge";
import {
  STATUT_DOSSIER_LABELS,
  STATUTS_DOSSIER,
  TYPE_DOSSIER_LABELS,
  TYPES_DOSSIER,
} from "../_lib/inscriptions";
import { Formulaire } from "@/components/formulaire/Formulaire";

/**
 * Dossiers d'inscription — GET /dossiers-inscription (paginé). Le statut
 * initial vient de l'URL (`?statut=`), posé par les compteurs du tableau de
 * bord ; année active par défaut.
 */
function DossiersListe() {
  const { accessToken } = useAuthStore();
  const statutUrl = useSearchParams().get("statut") ?? "";

  const [statut, setStatut] = useState(STATUTS_DOSSIER.some((s) => s === statutUrl) ? statutUrl : "");
  const [typeDossier, setTypeDossier] = useState("");
  const [anneeId, setAnneeId] = useState("");
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");

  const params: Record<string, string> = {};
  if (statut) params.statut = statut;
  if (typeDossier) params.typeDossier = typeDossier;
  if (anneeId) params.anneeId = anneeId;
  if (q) params.q = q;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<DossierListItem>(
    "/dossiers-inscription",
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
        title="Dossiers d'inscription"
        description="Constituer, traiter et valider les inscriptions et réinscriptions."
        action={<LinkButton href="/scolarite/dossiers/nouveau">Nouveau dossier</LinkButton>}
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="recherche" className="text-sm font-medium text-navy">
              Étudiant
            </label>
            <input
              id="recherche"
              type="search"
              maxLength={100}
              value={saisie}
              onChange={(e) => {
                setSaisie(e.target.value);
                if (e.target.value === "" && q) filtrer(() => setQ(""));
              }}
              placeholder="Nom, prénom, matricule ou INE"
              className={INPUT_CLASS}
            />
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} />
            Rechercher
          </button>
        </Formulaire>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="min-w-0">
            <label htmlFor="filtre-statut" className="text-sm font-medium text-navy">
              Statut
            </label>
            <select
              id="filtre-statut"
              value={statut}
              onChange={(e) => filtrer(() => setStatut(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Tous</option>
              {STATUTS_DOSSIER.map((s) => (
                <option key={s} value={s}>
                  {STATUT_DOSSIER_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="filtre-type" className="text-sm font-medium text-navy">
              Type
            </label>
            <select
              id="filtre-type"
              value={typeDossier}
              onChange={(e) => filtrer(() => setTypeDossier(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Tous</option>
              {TYPES_DOSSIER.map((t) => (
                <option key={t} value={t}>
                  {TYPE_DOSSIER_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="filtre-annee" className="text-sm font-medium text-navy">
              Année universitaire
            </label>
            <AnneeSelect id="filtre-annee" value={anneeId} onChange={(id) => filtrer(() => setAnneeId(id))} />
          </div>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des dossiers…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data && data.length === 0 && (
        <EmptyState message="Aucun dossier ne correspond à ces critères." />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/scolarite/dossiers/${d.id}`}
                  className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 truncate font-medium text-navy">
                      {d.etudiantPrenom} {d.etudiantNom}
                    </p>
                    <StatutDossierBadge statut={d.statutDossier} />
                  </div>
                  <p className="mt-1 truncate text-sm text-navy/60">
                    {d.classeLibelle} · {d.filiere}
                  </p>
                  <p className="mt-1 text-xs text-navy/60">
                    {d.matricule ?? "Sans matricule"}
                    {d.dateSoumission && ` · Soumis le ${formatDate(d.dateSoumission)}`}
                  </p>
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
                  <th className="px-4 py-3 font-medium">Matricule</th>
                  <th className="px-4 py-3 font-medium">Classe</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Filière</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Soumis le</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody>
                {data.map((d) => (
                  <tr key={d.id} className="border-b border-navy/5 last:border-0">
                    <td className="px-4 py-3">
                      <Link
                        href={`/scolarite/dossiers/${d.id}`}
                        className="font-medium text-navy underline-offset-2 hover:underline"
                      >
                        {d.etudiantPrenom} {d.etudiantNom}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-navy/70">{d.matricule ?? "—"}</td>
                    <td className="px-4 py-3 text-navy/70">{d.classeLibelle}</td>
                    <td className="hidden px-4 py-3 text-navy/70 lg:table-cell">{d.filiere}</td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-navy/70 lg:table-cell">
                      {formatDate(d.dateSoumission)}
                    </td>
                    <td className="px-4 py-3">
                      <StatutDossierBadge statut={d.statutDossier} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="dossier(s)" />}
        </>
      )}
    </div>
  );
}

export default function DossiersPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des dossiers…" />}>
      <DossiersListe />
    </Suspense>
  );
}
