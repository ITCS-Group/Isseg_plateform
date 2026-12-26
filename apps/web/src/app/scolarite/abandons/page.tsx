"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { Abandon, StatutAbandon } from "@/lib/types/abandons";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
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
import { RepriseCartes } from "@/components/reprises/ListeReprises";
import { A_TRAITER, ABANDON_BADGES, PAGE_ABANDONS_SCOLARITE, STATUTS_ABANDON } from "@/components/reprises/reprises";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Abandons d'un statut (`""` : tous) — GET /abandons (paginé). */
function Abandons({ statut }: { statut: StatutAbandon | "" }) {
  const { accessToken } = useAuthStore();
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Abandon>("/abandons", {
    token: accessToken,
    params: { ...(statut && { statut }), ...(q && { q }) },
    enabled: !!accessToken,
  });

  function chercher(valeur: string) {
    setQ(valeur);
    setPage(1);
  }

  return (
    <>
      <Formulaire
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          chercher(saisie.trim());
        }}
        role="search"
        className="mt-4 flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 sm:flex-row sm:items-end"
      >
        <div className="min-w-0 flex-1">
          <Field label="Étudiant" htmlFor="recherche">
            <input
              id="recherche"
              type="search"
              maxLength={100}
              value={saisie}
              onChange={(e) => {
                setSaisie(e.target.value);
                if (e.target.value === "" && q) chercher("");
              }}
              placeholder="Nom, prénom ou matricule"
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        <button type="submit" className={PRIMARY_BUTTON_CLASS}>
          <Search size={16} strokeWidth={2} aria-hidden="true" />
          Rechercher
        </button>
      </Formulaire>
      {status === "loading" && <LoadingState label="Chargement des abandons…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && !data?.length && (
        <EmptyState
          message={q || statut ? "Aucun abandon ne correspond à ces critères." : "Aucun abandon n'a été signalé."}
        />
      )}
      {status === "ready" && !!data?.length && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((a) => (
              <li key={a.id}>
                <Link
                  href={`${PAGE_ABANDONS_SCOLARITE}/${a.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block break-words font-medium text-navy">
                      {a.etudiant.prenom} {a.etudiant.nom}
                    </span>
                    <span className="mt-1 block break-words text-sm text-navy/60">
                      {a.etudiant.matricule ?? "Sans matricule"} · {a.annee.libelle} · constaté le{" "}
                      {formatDate(a.dateConstat)}
                    </span>
                  </span>
                  <span className="flex-shrink-0">
                    <StatusBadge {...ABANDON_BADGES[a.statut]} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="abandon(s)" />}
        </>
      )}
    </>
  );
}

function AbandonsListe() {
  const statutUrl = useSearchParams().get("statut") ?? "";
  const connu = statutUrl === A_TRAITER || STATUTS_ABANDON.some((s) => s === statutUrl);
  const [vue, setVue] = useState(connu ? statutUrl : "");

  return (
    <div>
      <PageHeader
        title="Abandons et reprises"
        description="Étudiants qui ont quitté leurs études en cours d'année, et leurs demandes de reprise."
        action={<LinkButton href={`${PAGE_ABANDONS_SCOLARITE}/nouveau`}>Signaler un abandon</LinkButton>}
      />
      <div className="mt-6 rounded-2xl border border-navy/10 bg-white p-4">
        <Field label="Afficher" htmlFor="filtre-statut">
          <select id="filtre-statut" value={vue} onChange={(e) => setVue(e.target.value)} className={INPUT_CLASS}>
            <option value="">Tous les abandons</option>
            <option value={A_TRAITER}>Demandes à traiter par la Scolarité</option>
            {STATUTS_ABANDON.map((s) => (
              <option key={s} value={s}>
                {ABANDON_BADGES[s].label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {/* `key` : un changement de vue repart de la première page. */}
      {vue === A_TRAITER ? (
        <RepriseCartes vue="" adresse={(r) => `${PAGE_ABANDONS_SCOLARITE}/${r.entityId}`} />
      ) : (
        <Abandons key={vue} statut={vue as StatutAbandon | ""} />
      )}
    </div>
  );
}

export default function AbandonsPage() {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement des abandons…" />}>
      <AbandonsListe />
    </Suspense>
  );
}
