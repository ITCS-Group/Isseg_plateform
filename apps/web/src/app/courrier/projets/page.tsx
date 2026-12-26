"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { ProjetActe } from "@/lib/types/projets-actes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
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
import { libelleRubrique } from "../_lib/courriers";
import {
  badgeProjet,
  PAGE_PROJETS,
  peutRediger,
  STATUT_PROJET_LABELS,
  STATUTS_PROJET,
} from "../_lib/projets-actes";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Projets d'actes, le dernier modifié d'abord — GET /projets-actes. `?statut=` présélectionne un état. */
function ProjetsListe() {
  const { accessToken, user } = useAuthStore();
  const roles = user?.roles ?? [];
  const statutUrl = useSearchParams().get("statut") ?? "";
  const [statut, setStatut] = useState(STATUTS_PROJET.some((s) => s === statutUrl) ? statutUrl : "");
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");

  const params: Record<string, string> = {};
  if (statut) params.statut = statut;
  if (q) params.q = q;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ProjetActe>("/projets-actes", {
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
      <PageHeader
        title="Projets d'actes"
        description="Notes de service, circulaires et autres actes, de la rédaction à la signature."
        action={peutRediger(roles) && <LinkButton href={`${PAGE_PROJETS}/nouveau`}>Nouveau projet</LinkButton>}
      />

      <div className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 lg:grid-cols-[minmax(0,1fr)_14rem]">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Objet" htmlFor="recherche">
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
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </Formulaire>
        <Field label="État" htmlFor="filtre-statut">
          <select
            id="filtre-statut"
            value={statut}
            onChange={(e) => filtrer(() => setStatut(e.target.value))}
            className={INPUT_CLASS}
          >
            <option value="">Tous</option>
            {STATUTS_PROJET.map((s) => (
              <option key={s} value={s}>
                {STATUT_PROJET_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement des projets…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            Object.keys(params).length === 0 ? "Aucun projet d'acte." : "Aucun projet ne correspond à ces critères."
          }
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((p) => (
              <li key={p.id}>
                <Link
                  href={`${PAGE_PROJETS}/${p.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="break-words font-medium text-navy">{p.objet}</p>
                    <p className="mt-1 break-words text-xs text-navy/60">
                      {libelleRubrique(p.rubrique)}
                      {p.numeroActe ? ` · N° ${p.numeroActe}` : ` · Version ${p.revisionCourante}`} · Dernière action
                      le {formatDateTime(p.updatedAt)}
                    </p>
                  </div>
                  <div className="flex-shrink-0">
                    <StatusBadge {...badgeProjet(p.statut, roles)} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="projet(s)" />}
        </>
      )}
    </div>
  );
}

export default function ProjetsActesPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des projets…" />}>
      <ProjetsListe />
    </Suspense>
  );
}
