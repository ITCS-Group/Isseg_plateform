"use client";

import { useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { DetailItem, Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { natureDe, TYPE_PUBLICATION_LABELS, TYPES_PUBLICATION } from "@/app/publications/_lib/publications";
import { useAuthStore } from "@/lib/auth";
import type { NoticePublication } from "@/lib/types/publications";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Publications parues, ouvertes à tout compte — GET /publications/catalogue (paginé, notices seules). */
export function CataloguePublications() {
  const { accessToken } = useAuthStore();
  const [type, setType] = useState("");
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const [tropCourt, setTropCourt] = useState(false);
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<NoticePublication>(
    "/publications/catalogue",
    { token: accessToken, params: { ...(type && { type }), ...(q && { q }) }, enabled: !!accessToken },
  );

  function chercher(valeur: string) {
    setQ(valeur);
    setPage(1);
  }

  return (
    <div>
      <PageHeader
        title="Publications de l'ISSEG"
        description="Ouvrages et revues parus aux Éditions universitaires, les plus récents d'abord."
      />
      <Formulaire
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          const titre = saisie.trim();
          // L'API refuse un titre d'un seul caractère.
          setTropCourt(titre.length === 1);
          if (titre.length !== 1) chercher(titre);
        }}
        role="search"
        className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 lg:grid-cols-[1fr_14rem_auto] lg:items-end"
      >
        <Field label="Titre" htmlFor="recherche">
          <input
            id="recherche"
            type="search"
            maxLength={100}
            value={saisie}
            onChange={(e) => {
              setSaisie(e.target.value);
              setTropCourt(false);
              // La croix du champ vide aussi le filtre.
              if (!e.target.value && q) chercher("");
            }}
            placeholder="Un ou plusieurs mots du titre"
            className={INPUT_CLASS}
            aria-invalid={tropCourt}
            aria-describedby={tropCourt ? "recherche-erreur" : undefined}
          />
          {tropCourt && (
            <p id="recherche-erreur" role="alert" className="mt-1 text-sm text-status-red">
              Saisissez au moins deux caractères.
            </p>
          )}
        </Field>
        <Field label="Type" htmlFor="filtre-type">
          <select
            id="filtre-type"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">Tous les types</option>
            {TYPES_PUBLICATION.map((t) => (
              <option key={t} value={t}>
                {TYPE_PUBLICATION_LABELS[t]}
              </option>
            ))}
          </select>
        </Field>
        <button type="submit" className={PRIMARY_BUTTON_CLASS}>
          <Search size={16} strokeWidth={2} aria-hidden="true" />
          Rechercher
        </button>
      </Formulaire>

      {status === "loading" && <LoadingState label="Chargement du catalogue…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && !data?.length && (
        <EmptyState
          message={type || q ? "Aucune publication ne correspond à ces critères." : "Aucune publication n'est encore parue."}
        />
      )}
      {status === "ready" && !!data?.length && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((p) => (
              <li key={p.id} className="rounded-2xl border border-navy/10 bg-white p-4 md:p-5">
                <h2 className="break-words font-medium text-navy">{p.titre}</h2>
                <p className="mt-1 break-words text-sm text-navy/70">{p.auteurs.join(", ")}</p>
                <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <DetailItem label="Type">{natureDe(p)}</DetailItem>
                  {p.datePublication && <DetailItem label="Parution">{formatDate(p.datePublication)}</DetailItem>}
                  {p.isbn && <DetailItem label="ISBN">{p.isbn}</DetailItem>}
                  {p.codeArchive && <DetailItem label="Code d'archive">{p.codeArchive}</DetailItem>}
                </dl>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="publication(s)" />}
        </>
      )}
    </div>
  );
}
