"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, LinkButton, PRIMARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { Authentification } from "@/lib/types/authentifications";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { badgeAuthentification, CODES_RESULTAT, CODES_STATUT, RESULTATS, STATUTS } from "./authentifications";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Demandes d'authentification — GET /authentifications-diplomes (paginé). */
export function ListeAuthentifications({ base, instruit = false }: { base: string; instruit?: boolean }) {
  const { accessToken } = useAuthStore();
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  /** Un statut, ou un résultat : une demande conclue se cherche par son résultat. */
  const [etat, setEtat] = useState("");

  const params: Record<string, string> = {};
  if (q) params.q = q;
  if (etat) params[etat in STATUTS ? "statut" : "resultat"] = etat;
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Authentification>(
    "/authentifications-diplomes",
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
        title="Authentification des diplômes"
        description="Demandes de tiers qui veulent savoir si un diplôme a bien été délivré par l'ISSEG."
        action={instruit && <LinkButton href={`${base}/nouveau`}>Nouvelle demande</LinkButton>}
      />
      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Recherche" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie}
                onChange={(e) => {
                  setSaisie(e.target.value);
                  if (e.target.value === "" && q) filtrer(() => setQ(""));
                }}
                placeholder="Demandeur, nom ou numéro du diplôme"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </Formulaire>
        <div className="mt-3">
          <Field label="État" htmlFor="filtre-etat">
            <select
              id="filtre-etat"
              value={etat}
              onChange={(e) => filtrer(() => setEtat(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Toutes</option>
              {CODES_STATUT.map((s) => (
                <option key={s} value={s}>
                  {STATUTS[s]}
                </option>
              ))}
              {CODES_RESULTAT.map((r) => (
                <option key={r} value={r}>
                  Conclue : {RESULTATS[r].label.toLowerCase()}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des demandes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={q || etat ? "Aucune demande ne correspond à ces critères." : "Aucune demande enregistrée."} />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((a) => (
              <li key={a.id}>
                <Link
                  href={`${base}/${a.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block break-words font-medium text-navy">
                      {a.prenom} {a.nom}
                    </span>
                    <span className="mt-1 block break-words text-sm text-navy/70">Demandé par {a.demandeur}</span>
                    <span className="mt-1 block break-words text-xs text-navy/60">
                      {a.numero ? `Diplôme ${a.numero}` : "Numéro non indiqué"} · Reçue le {formatDate(a.createdAt)}
                    </span>
                  </span>
                  <span className="shrink-0">
                    <StatusBadge {...badgeAuthentification(a)} />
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
