"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { LotNotes } from "@/lib/types/lots-notes";
import type { SessionNotes } from "@/lib/types/notes-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { SESSION_LABELS } from "@/app/etudiant/_lib/notes";
import { Formulaire } from "@/components/formulaire/Formulaire";

const SESSIONS = Object.keys(SESSION_LABELS) as SessionNotes[];

/** Notes publiées que le compte peut consulter — GET /lots-notes/depots, dernières publiées d'abord. */
export function ListeDepots({ base, description, vide }: { base: string; description: string; vide: string }) {
  const { accessToken } = useAuthStore();
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const [session, setSession] = useState("");

  const params: Record<string, string> = {};
  if (q) params.q = q;
  if (session) params.session = session;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<LotNotes>("/lots-notes/depots", {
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
    filtrer(() => setQ(saisie.trim()));
  }

  return (
    <div>
      <PageHeader title="Notes publiées" description={description} />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Cours, classe ou année" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie}
                onChange={(e) => {
                  setSaisie(e.target.value);
                  if (e.target.value === "" && q) filtrer(() => setQ(""));
                }}
                placeholder="Titre, code ou 2026-2027"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </Formulaire>
        <div className="mt-3 min-w-0 md:w-1/3">
          <Field label="Session" htmlFor="filtre-session">
            <select
              id="filtre-session"
              value={session}
              onChange={(e) => filtrer(() => setSession(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Toutes</option>
              {SESSIONS.map((s) => (
                <option key={s} value={s}>
                  {SESSION_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des notes publiées…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={q || session ? "Aucune note publiée ne correspond à ces critères." : vide} />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          {/* Mobile : cartes empilées */}
          <ul className="mt-4 space-y-3 md:hidden">
            {data.map((l) => (
              <li key={l.id}>
                <Link
                  href={`${base}/${l.id}`}
                  className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
                >
                  <p className="break-words font-medium text-navy">{l.coursTitre}</p>
                  <p className="mt-1 break-words text-sm text-navy/60">
                    {l.coursCode} · {l.classeLibelle}
                  </p>
                  <p className="mt-1 text-xs text-navy/60">
                    {l.anneeLibelle}, {SESSION_LABELS[l.session].toLowerCase()}
                  </p>
                  <p className="mt-1 text-xs text-navy/60">
                    Publié le {formatDate(l.publieLe)}
                    {l.versionRectificative > 0 && ", rectifié depuis"}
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
                  <th className="px-4 py-3 font-medium">Cours</th>
                  <th className="px-4 py-3 font-medium">Classe</th>
                  <th className="px-4 py-3 font-medium">Publié le</th>
                </tr>
              </thead>
              <tbody>
                {data.map((l) => (
                  <tr key={l.id} className="border-b border-navy/5 last:border-0">
                    <td className="break-words px-4 py-3">
                      <Link
                        href={`${base}/${l.id}`}
                        className="font-medium text-navy underline-offset-2 hover:underline"
                      >
                        {l.coursTitre}
                      </Link>
                      <p className="text-xs text-navy/60">{l.coursCode}</p>
                    </td>
                    <td className="break-words px-4 py-3 text-navy/70">
                      {l.classeLibelle}
                      <p className="text-xs text-navy/60">
                        {l.anneeLibelle}, {SESSION_LABELS[l.session].toLowerCase()}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-navy/70">
                      {formatDate(l.publieLe)}
                      {l.versionRectificative > 0 && <p className="text-xs text-navy/60">Rectifié depuis</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="publication(s)" />}
        </>
      )}
    </div>
  );
}
