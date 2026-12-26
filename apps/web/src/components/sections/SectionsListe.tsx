"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import type { PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { DepartementPicker } from "@/app/admin/referentiels/_components/Pickers";
import { LIST_PAGE_SIZE } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  LinkButton,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { SectionAcademique } from "@/lib/types/sections";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { gereLesSections } from "./roles";
import { SectionBadges } from "./SectionBadges";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface Filtres {
  q: string;
  departement: PickerOption | null;
  /** "" : toutes. */
  actif: "" | "true" | "false";
}

const SANS_FILTRE: Filtres = { q: "", departement: null, actif: "" };

/** Liste des sections — GET /sections. `base` : adresse de la page dans l'espace qui l'affiche. */
export function SectionsListe({ base }: { base: string }) {
  const { user, accessToken } = useAuthStore();
  const gestion = gereLesSections(user?.roles);
  const [saisie, setSaisie] = useState<Filtres>(SANS_FILTRE);
  const [filtres, setFiltres] = useState<Filtres>(SANS_FILTRE);

  const params: Record<string, string> = {};
  if (filtres.q) params.q = filtres.q;
  if (filtres.departement) params.departementId = filtres.departement.id;
  if (filtres.actif) params.actif = filtres.actif;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<SectionAcademique>("/sections", {
    token: accessToken,
    limit: LIST_PAGE_SIZE,
    params,
    enabled: !!accessToken,
  });

  function appliquer(suivants: Filtres) {
    setSaisie(suivants);
    setFiltres(suivants);
    setPage(1);
  }

  const filtree = Object.keys(params).length > 0;

  return (
    <div>
      <PageHeader
        title="Sections"
        description="Les sections de chaque département. Le chef de section y valide les notes des filières rattachées."
        action={
          gestion && (
            <LinkButton href={`${base}/nouveau`}>
              <Plus size={16} strokeWidth={2} />
              Nouvelle section
            </LinkButton>
          )
        }
      />

      <Formulaire
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          appliquer({ ...saisie, q: saisie.q.trim() });
        }}
        role="search"
        className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 lg:grid-cols-2"
      >
        <Field label="Code ou libellé" htmlFor="q">
          <input
            id="q"
            type="search"
            maxLength={100}
            value={saisie.q}
            onChange={(e) => setSaisie({ ...saisie, q: e.target.value })}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="État" htmlFor="filtre-actif">
          <select
            id="filtre-actif"
            value={saisie.actif}
            onChange={(e) => setSaisie({ ...saisie, actif: e.target.value as Filtres["actif"] })}
            className={INPUT_CLASS}
          >
            <option value="">Toutes</option>
            <option value="true">Actives</option>
            <option value="false">Désactivées</option>
          </select>
        </Field>
        <div className="min-w-0 lg:col-span-2">
          <Field label="Département" htmlFor="filtre-departement">
            <DepartementPicker
              id="filtre-departement"
              value={saisie.departement}
              onChange={(departement) => setSaisie({ ...saisie, departement })}
              emptyLabel="Tous les départements"
              allowClear
            />
          </Field>
        </div>
        <div className="flex gap-2 lg:col-span-2">
          <button type="submit" className={`${PRIMARY_BUTTON_CLASS} flex-1 sm:flex-none`}>
            <Search size={16} strokeWidth={2} />
            Rechercher
          </button>
          {filtree && (
            <button
              type="button"
              onClick={() => appliquer(SANS_FILTRE)}
              className={`${SECONDARY_BUTTON_CLASS} flex-1 sm:flex-none`}
            >
              Effacer
            </button>
          )}
        </div>
      </Formulaire>

      {status === "loading" && <LoadingState label="Chargement des sections…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            filtree
              ? "Aucune section ne correspond à votre recherche."
              : gestion
                ? "Aucune section n'est encore enregistrée."
                : "Aucune section ne vous est rattachée. Si vous en attendiez, demandez à l'administrateur de vérifier votre rattachement."
          }
        />
      )}
      {status === "ready" && !!data?.length && (
        <>
          <ul className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {data.map((s) => (
              <li key={s.id} className="min-w-0">
                <Link
                  href={`${base}/${s.id}`}
                  className="block h-full rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words font-medium text-navy">{s.libelle}</span>
                    <SectionBadges section={s} />
                  </span>
                  <span className="mt-1 block break-words text-sm text-navy/60">
                    <span className="font-mono">{s.code}</span> · {s.departement.nom}
                  </span>
                  {s.chefSection && (
                    <span className="mt-1 block break-words text-sm text-navy/60">
                      Chef : {s.chefSection.prenom} {s.chefSection.nom}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="section(s)" />}
        </>
      )}
    </div>
  );
}
