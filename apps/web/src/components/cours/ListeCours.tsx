"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { Cours } from "@/lib/types/cours";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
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
import { badgeCours, ROLE_VALIDATION_COURS, STATUT_COURS_LABELS, STATUTS_COURS } from "./cours";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface ListeCoursProps {
  /** Adresse de la liste dans l'espace du lecteur. */
  base: string;
  titre: string;
  description: string;
  /** Liste vide, sans recherche ni filtre. */
  aucun: string;
  /** Le lecteur peut créer un cours. */
  creation?: boolean;
}

function Liste({ base, titre, description, aucun, creation }: ListeCoursProps) {
  const { user, accessToken } = useAuthStore();
  const valide = !!user?.roles.includes(ROLE_VALIDATION_COURS);
  const statutUrl = useSearchParams().get("statut") ?? "";
  const [statut, setStatut] = useState(STATUTS_COURS.some((s) => s === statutUrl) ? statutUrl : "");
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Cours>("/cours-scenarises", {
    token: accessToken,
    params: { ...(q && { q }), ...(statut && { statut }) },
    enabled: !!accessToken,
  });

  /** Tout changement de filtre revient à la première page. */
  function filtrer(appliquer: () => void) {
    appliquer();
    setPage(1);
  }

  return (
    <div>
      <PageHeader
        title={titre}
        description={description}
        action={
          creation && (
            <LinkButton href={`${base}/nouveau`}>
              <Plus size={16} strokeWidth={2} />
              Nouveau cours
            </LinkButton>
          )
        }
      />
      <div className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 lg:grid-cols-[1fr_18rem] lg:items-end">
        <Formulaire
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            filtrer(() => setQ(saisie.trim()));
          }}
          role="search"
          className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end"
        >
          <div className="min-w-0 flex-1">
            <Field label="Code ou intitulé" htmlFor="recherche">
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
        <Field label="Afficher" htmlFor="filtre-statut">
          <select
            id="filtre-statut"
            value={statut}
            onChange={(e) => filtrer(() => setStatut(e.target.value))}
            className={INPUT_CLASS}
          >
            <option value="">Tous les cours</option>
            {STATUTS_COURS.map((s) => (
              <option key={s} value={s}>
                {STATUT_COURS_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement des cours…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && !data?.length && (
        <EmptyState
          message={
            q ? "Aucun cours ne correspond à cette recherche." : statut ? "Aucun cours dans cet état." : aucun
          }
        />
      )}
      {status === "ready" && !!data?.length && (
        <>
          <ul className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {data.map((c) => (
              <li key={c.id} className="min-w-0">
                <Link
                  href={`${base}/${c.id}`}
                  className="block h-full rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30"
                >
                  <span className="block break-words font-medium text-navy">{c.titre}</span>
                  <span className="mt-1 block break-all font-mono text-xs text-navy/60">{c.codeCours}</span>
                  <span className="mt-1 block break-words text-sm text-navy/60">
                    {c.enseignant.prenom} {c.enseignant.nom} · {nombreDeClasses(c.nombreClasses)}
                  </span>
                  <span className="mt-2 block">
                    <StatusBadge {...badgeCours(c.statutValidation, valide)} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="cours" />}
        </>
      )}
    </div>
  );
}

const nombreDeClasses = (n: number) => (n === 0 ? "aucune classe" : n === 1 ? "1 classe" : `${n} classes`);

/** Cours que le compte peut lire — GET /cours-scenarises, limité par l'API au périmètre du rôle. */
export function ListeCours(props: ListeCoursProps) {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des cours…" />}>
      <Liste {...props} />
    </Suspense>
  );
}
