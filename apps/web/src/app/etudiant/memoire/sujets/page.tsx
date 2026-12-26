"use client";

import { useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { SujetRepertoire } from "@/lib/types/memoires";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Répertoire des sujets déjà pris, sans nom d'étudiant — GET /memoires/sujets. */
export default function SujetsPage() {
  const { accessToken } = useAuthStore();
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<SujetRepertoire>("/memoires/sujets", {
    token: accessToken,
    limit: 20,
    params: q ? { q } : undefined,
    enabled: !!accessToken,
  });

  function chercher(texte: string) {
    setQ(texte);
    setPage(1);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    chercher(saisie.trim());
  }

  return (
    <div>
      <BackLink href="/etudiant/memoire" label="Retour au mémoire" />
      <div className="mt-3">
        <PageHeader
          title="Sujets déjà pris"
          description="Un sujet de cette liste ne peut pas être proposé à nouveau à l'identique."
        />
      </div>
      <Formulaire
        onSubmit={handleSubmit}
        role="search"
        className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 md:grid-cols-[1fr_auto] md:items-end"
      >
        <div className="min-w-0">
          <label htmlFor="recherche-sujet" className="text-sm font-medium text-navy">
            Mots du sujet
          </label>
          <input
            id="recherche-sujet"
            type="search"
            minLength={2}
            maxLength={100}
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
            placeholder="Ex. lecture au primaire"
            className={INPUT_CLASS}
          />
        </div>
        <div className="flex gap-2">
          <button type="submit" className={`${PRIMARY_BUTTON_CLASS} flex-1 md:flex-none`}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
          {q && (
            <button
              type="button"
              onClick={() => {
                setSaisie("");
                chercher("");
              }}
              className={`${SECONDARY_BUTTON_CLASS} flex-1 md:flex-none`}
            >
              Effacer
            </button>
          )}
        </div>
      </Formulaire>
      {status === "loading" && <LoadingState label="Chargement des sujets…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={q ? "Aucun sujet ne contient ces mots." : "Aucun sujet n'est encore enregistré."} />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-navy/5 rounded-2xl border border-navy/10 bg-white">
            {data.map((s) => (
              <li key={s.id} className="min-w-0 px-4 py-3">
                <p className="break-words text-sm font-medium text-navy">{s.sujet}</p>
                <p className="mt-1 break-words text-xs text-navy/60">
                  {s.filiere} · {s.annee}
                  {s.statut === "SOUTENU" && " · Soutenu"}
                </p>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="sujet(s)" />}
        </>
      )}
    </div>
  );
}
