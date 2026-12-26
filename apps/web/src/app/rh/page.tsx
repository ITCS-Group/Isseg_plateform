"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  LinkButton,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
} from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { FichePersonnel } from "@/lib/types/personnel";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { ChoixDepartement } from "./_components/ChoixDepartement";
import { PAGE_PERSONNEL, STATUTS_EMPLOI } from "./_lib/personnel";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Une valeur vide ne filtre pas. Par défaut, les personnes en activité. */
const DEPART = { q: "", departementId: "", statutEmploi: "", enseignant: "", actif: "true" };

/** Fiches du personnel — GET /personnels. */
export default function PersonnelPage() {
  const { accessToken } = useAuthStore();
  const [saisie, setSaisie] = useState(DEPART);
  const [filtres, setFiltres] = useState(DEPART);
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<FichePersonnel>("/personnels", {
    token: accessToken,
    params: Object.fromEntries(Object.entries(filtres).filter(([, v]) => v)),
    enabled: !!accessToken,
  });

  function appliquer(suivants: typeof DEPART) {
    setSaisie(suivants);
    setFiltres(suivants);
    setPage(1);
  }

  const filtree = JSON.stringify(filtres) !== JSON.stringify(DEPART);

  return (
    <div>
      <PageHeader
        title="Personnel"
        description="Fiches des agents de l'institut : poste, statut et département."
        action={
          <LinkButton href={`${PAGE_PERSONNEL}/nouveau`}>
            <Plus size={16} strokeWidth={2} />
            Nouvelle fiche
          </LinkButton>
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
        <div className="min-w-0 lg:col-span-2">
          <Field label="Nom, matricule ou poste" htmlFor="q">
            <input
              id="q"
              type="search"
              maxLength={100}
              value={saisie.q}
              onChange={(e) => setSaisie({ ...saisie, q: e.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        <ChoixDepartement
          id="filtre-departement"
          value={saisie.departementId}
          onChange={(departementId) => setSaisie({ ...saisie, departementId })}
          vide="Tous les départements"
        />
        <Field label="Statut" htmlFor="filtre-statut">
          <select
            id="filtre-statut"
            value={saisie.statutEmploi}
            onChange={(e) => setSaisie({ ...saisie, statutEmploi: e.target.value })}
            className={INPUT_CLASS}
          >
            <option value="">Tous</option>
            {Object.entries(STATUTS_EMPLOI).map(([valeur, libelle]) => (
              <option key={valeur} value={valeur}>
                {libelle}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Enseignement" htmlFor="filtre-enseignant">
          <select
            id="filtre-enseignant"
            value={saisie.enseignant}
            onChange={(e) => setSaisie({ ...saisie, enseignant: e.target.value })}
            className={INPUT_CLASS}
          >
            <option value="">Tout le personnel</option>
            <option value="true">Enseignants</option>
            <option value="false">Autres agents</option>
          </select>
        </Field>
        <Field label="Situation" htmlFor="filtre-actif">
          <select
            id="filtre-actif"
            value={saisie.actif}
            onChange={(e) => setSaisie({ ...saisie, actif: e.target.value })}
            className={INPUT_CLASS}
          >
            <option value="true">En activité</option>
            <option value="false">Partis ou suspendus</option>
            <option value="">Tous</option>
          </select>
        </Field>
        <div className="flex gap-2 lg:col-span-2">
          <button type="submit" className={`${PRIMARY_BUTTON_CLASS} flex-1 sm:flex-none`}>
            <Search size={16} strokeWidth={2} />
            Rechercher
          </button>
          {filtree && (
            <button
              type="button"
              onClick={() => appliquer(DEPART)}
              className={`${SECONDARY_BUTTON_CLASS} flex-1 sm:flex-none`}
            >
              Effacer
            </button>
          )}
        </div>
      </Formulaire>

      {status === "loading" && <LoadingState label="Chargement des fiches…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && !data?.length && (
        <EmptyState
          message={filtree ? "Aucune fiche ne correspond à votre recherche." : "Aucune fiche n'est encore enregistrée."}
        />
      )}
      {status === "ready" && !!data?.length && (
        <>
          <ul className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {data.map((p) => (
              <li key={p.id} className="min-w-0">
                <Link
                  href={`${PAGE_PERSONNEL}/${p.id}`}
                  className="block h-full rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words font-medium text-navy">
                      {p.prenom} {p.nom}
                    </span>
                    {p.enseignant && <StatusBadge label="Enseignant" className="bg-navy/10 text-navy" />}
                    {!p.actif && (
                      <StatusBadge label="Parti ou suspendu" className="bg-status-neutral/10 text-status-neutral" />
                    )}
                  </span>
                  <span className="mt-1 block break-words text-sm text-navy/60">
                    {p.poste} · {STATUTS_EMPLOI[p.statutEmploi]}
                  </span>
                  <span className="mt-0.5 block break-words text-sm text-navy/60">
                    {p.departement?.nom ?? "Sans département"} · {p.matricule}
                  </span>
                  {p.enseignant && (
                    <span className="mt-0.5 block break-words text-sm text-navy/60">
                      {p.enseignant.grade} · {p.enseignant.specialite}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="fiche(s)" />}
        </>
      )}
    </div>
  );
}
