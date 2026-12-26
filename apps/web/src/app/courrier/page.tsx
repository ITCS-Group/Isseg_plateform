"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { Courrier, RegistreCourrier } from "@/lib/types/courriers";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, LinkButton, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { CourriersTable } from "./_components/CourriersTable";
import {
  anneesRegistre,
  CODES_REGISTRES,
  estRegistre,
  libelleRubrique,
  PAGE_COURRIER,
  peutEnregistrer,
  REGISTRES,
} from "./_lib/courriers";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Registres du Secrétariat central — GET /courriers (paginé). `?registre=` ouvre l'un d'eux. */
function RegistresListe() {
  const { accessToken, user } = useAuthStore();
  const registreUrl = useSearchParams().get("registre");
  const [registre, setRegistre] = useState<RegistreCourrier | "">(estRegistre(registreUrl) ? registreUrl : "");
  const [annee, setAnnee] = useState("");
  const [rubrique, setRubrique] = useState("");
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const rubriques = useResource<{ rubriques: string[] }>("/courriers/rubriques", accessToken);

  const params: Record<string, string> = {};
  if (registre) params.registre = registre;
  if (annee) params.annee = annee;
  if (rubrique) params.rubrique = rubrique;
  if (q) params.q = q;

  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Courrier>("/courriers", {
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
        title="Registres du courrier"
        description="Courrier arrivé, courrier départ et actes de la Direction générale."
        action={
          peutEnregistrer(user?.roles ?? []) && (
            <LinkButton href={`${PAGE_COURRIER}/nouveau${registre ? `?registre=${registre}` : ""}`}>
              Enregistrer un courrier
            </LinkButton>
          )
        }
      />

      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Formulaire onSubmit={rechercher} role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Courrier" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie}
                onChange={(e) => {
                  setSaisie(e.target.value);
                  if (e.target.value === "" && q) filtrer(() => setQ(""));
                }}
                placeholder="Numéro, objet ou correspondant"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </Formulaire>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Registre" htmlFor="filtre-registre">
            <select
              id="filtre-registre"
              value={registre}
              onChange={(e) => filtrer(() => setRegistre(e.target.value as RegistreCourrier | ""))}
              className={INPUT_CLASS}
            >
              <option value="">Tous</option>
              {CODES_REGISTRES.map((r) => (
                <option key={r} value={r}>
                  {REGISTRES[r].label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Rubrique"
            htmlFor="filtre-rubrique"
            hint={rubriques.status === "error" ? "Liste indisponible pour le moment." : undefined}
          >
            <select
              id="filtre-rubrique"
              value={rubrique}
              onChange={(e) => filtrer(() => setRubrique(e.target.value))}
              disabled={!rubriques.data}
              className={INPUT_CLASS}
            >
              <option value="">Toutes</option>
              {rubriques.data?.rubriques.map((r) => (
                <option key={r} value={r}>
                  {libelleRubrique(r)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Année" htmlFor="filtre-annee">
            <select
              id="filtre-annee"
              value={annee}
              onChange={(e) => filtrer(() => setAnnee(e.target.value))}
              className={INPUT_CLASS}
            >
              <option value="">Toutes</option>
              {anneesRegistre().map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement des registres…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            Object.keys(params).length === 0
              ? "Aucun courrier enregistré."
              : "Aucun courrier ne correspond à ces critères."
          }
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <CourriersTable courriers={data} />
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="courrier(s)" />}
        </>
      )}
    </div>
  );
}

export default function RegistresPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des registres…" />}>
      <RegistresListe />
    </Suspense>
  );
}
