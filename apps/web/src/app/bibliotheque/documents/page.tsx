"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import type { DocumentAcademiqueResponseDto, TypeDocumentAcademique } from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "../_lib/permissions";
import { TYPE_DOCUMENT_LABELS } from "../_lib/labels";
import { PageHeader } from "../_components/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "../_components/FetchStates";
import { Forbidden } from "../_components/Forbidden";
import { PaginationBar } from "../_components/PaginationBar";
import { INPUT_CLASS, LinkButton, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, StatusBadge } from "../_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

const TYPES = Object.keys(TYPE_DOCUMENT_LABELS) as TypeDocumentAcademique[];

function DiffusionBadge({ doc }: { doc: DocumentAcademiqueResponseDto }) {
  if (!doc.diffusionAutorisee) {
    return <StatusBadge label="Non diffusé" className="bg-status-neutral/10 text-status-neutral" />;
  }
  if (doc.embargoJusqua && new Date(doc.embargoJusqua) > new Date()) {
    return <StatusBadge label="Sous embargo" className="bg-status-orange/10 text-status-orange" />;
  }
  return <StatusBadge label="Diffusé" className="bg-status-green/10 text-status-green" />;
}

/**
 * Mémoires et thèses — GET /documents-academiques, paginé, filtres `q`
 * (titre / mot-clé exact) et `type`. ETUDIANT / ENSEIGNANT ne reçoivent que
 * les documents diffusés hors embargo (filtrage backend) ; la colonne de
 * diffusion n'est donc utile qu'aux gestionnaires.
 */
export default function DocumentsPage() {
  const { accessToken, user } = useAuthStore();
  const roles = user?.roles ?? [];
  const peutVoir = hasBibliothequeCapability(roles, "documents", "view");
  const peutGerer = hasBibliothequeCapability(roles, "documents", "manage");

  const [draftQ, setDraftQ] = useState("");
  const [draftType, setDraftType] = useState<TypeDocumentAcademique | "">("");
  const [filters, setFilters] = useState<{ q: string; type: TypeDocumentAcademique | "" }>({ q: "", type: "" });

  const params: Record<string, string> = {};
  if (filters.q) params.q = filters.q;
  if (filters.type) params.type = filters.type;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<DocumentAcademiqueResponseDto>(
    "/documents-academiques",
    { token: accessToken, limit: 20, params, enabled: !!accessToken && peutVoir },
  );

  if (!peutVoir) {
    return <Forbidden backHref="/bibliotheque" backLabel="Retour au tableau de bord" />;
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFilters({ q: draftQ.trim(), type: draftType });
    setPage(1);
  }

  function resetFilters() {
    setDraftQ("");
    setDraftType("");
    setFilters({ q: "", type: "" });
    setPage(1);
  }

  const hasFilters = !!(filters.q || filters.type);

  return (
    <div>
      <PageHeader
        title="Mémoires et thèses"
        description="Documents académiques numérisés de l'ISSEG."
        action={
          peutGerer ? (
            <LinkButton href="/bibliotheque/documents/nouveau">
              <Plus size={16} strokeWidth={2} />
              Cataloguer un document
            </LinkButton>
          ) : undefined
        }
      />

      <Formulaire
        onSubmit={handleSubmit}
        className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 md:grid-cols-[1fr_auto_auto] md:items-end"
        role="search"
      >
        <div className="min-w-0">
          <label htmlFor="q" className="text-sm font-medium text-navy">
            Titre ou mot-clé
          </label>
          <input
            id="q"
            type="search"
            value={draftQ}
            onChange={(e) => setDraftQ(e.target.value)}
            placeholder="Ex. apprentissage"
            className={INPUT_CLASS}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor="type" className="text-sm font-medium text-navy">
            Type
          </label>
          <select
            id="type"
            value={draftType}
            onChange={(e) => setDraftType(e.target.value as TypeDocumentAcademique | "")}
            className={INPUT_CLASS}
          >
            <option value="">Tous les types</option>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_DOCUMENT_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button type="submit" className={`${PRIMARY_BUTTON_CLASS} flex-1 md:flex-none`}>
            <Search size={16} strokeWidth={2} />
            Rechercher
          </button>
          {hasFilters && (
            <button type="button" onClick={resetFilters} className={`${SECONDARY_BUTTON_CLASS} flex-1 md:flex-none`}>
              Effacer
            </button>
          )}
        </div>
      </Formulaire>

      {status === "loading" && <LoadingState label="Chargement des documents…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data && data.length === 0 && (
        <EmptyState
          message={hasFilters ? "Aucun document ne correspond à votre recherche." : "Aucun document disponible pour le moment."}
        />
      )}

      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((d) => (
              <li key={d.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/bibliotheque/documents/${d.id}`} className="min-w-0 font-medium text-navy hover:underline">
                    {d.titre}
                  </Link>
                  {peutGerer && <DiffusionBadge doc={d} />}
                </div>
                <p className="mt-1 truncate text-sm text-navy/60">
                  {d.auteurPrenom} {d.auteurNom}
                </p>
                <p className="mt-1 text-xs text-navy/60">
                  {TYPE_DOCUMENT_LABELS[d.type]} · {d.niveau} · {d.anneeUniversitaire}
                </p>
              </li>
            ))}
          </ul>

          {/* Tablette et desktop : tableau */}
          <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 text-navy/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Titre</th>
                  <th className="px-4 py-3 font-medium">Auteur</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell">Filière</th>
                  <th className="px-4 py-3 font-medium">Année</th>
                  {peutGerer && <th className="px-4 py-3 font-medium">Diffusion</th>}
                </tr>
              </thead>
              <tbody>
                {data.map((d) => (
                  <tr key={d.id} className="border-b border-navy/5 last:border-0 hover:bg-page">
                    <td className="max-w-xs px-4 py-3">
                      <Link href={`/bibliotheque/documents/${d.id}`} className="font-medium text-navy hover:underline">
                        {d.titre}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-navy/70">
                      {d.auteurPrenom} {d.auteurNom}
                    </td>
                    <td className="px-4 py-3 text-navy/70">{TYPE_DOCUMENT_LABELS[d.type]}</td>
                    <td className="hidden px-4 py-3 text-navy/70 lg:table-cell">
                      {d.filiere} ({d.niveau})
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-navy/70">{d.anneeUniversitaire}</td>
                    {peutGerer && (
                      <td className="px-4 py-3">
                        <DiffusionBadge doc={d} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="document(s)" />}
        </>
      )}
    </div>
  );
}
