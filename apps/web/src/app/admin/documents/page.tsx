"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { DocumentGenere } from "@/lib/types/documents-generes";
import type { RegistreNumerotation } from "@/lib/types/registres";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { badgeDocument, nomRegistre, PAGE_DOCUMENTS, STATUTS_DOCUMENT } from "./_lib/documents";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Documents numérotés produits en PDF — GET /documents (paginé, métadonnées seulement). */
export default function DocumentsGeneresPage() {
  const { accessToken } = useAuthStore();
  const [statut, setStatut] = useState("");
  const [registre, setRegistre] = useState("");
  const [saisie, setSaisie] = useState("");
  const [numero, setNumero] = useState("");
  // Seulement pour le filtre : s'ils ne se chargent pas, la liste reste utilisable.
  const registres = usePaginatedFetch<RegistreNumerotation>("/registres-numerotation", {
    token: accessToken,
    limit: 100,
    enabled: !!accessToken,
  });
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<DocumentGenere>("/documents", {
    token: accessToken,
    params: { ...(statut && { statut }), ...(registre && { registre }), ...(numero && { numero }) },
    enabled: !!accessToken,
  });

  function chercher(valeur: string) {
    setNumero(valeur);
    setPage(1);
  }

  return (
    <div className="min-w-0 p-4 md:p-6">
      <PageHeader
        title="Documents générés"
        description="Relevés, attestations, diplômes et bons produits en PDF : suivi, relance après un échec, révocation."
      />
      <Formulaire
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          chercher(saisie.trim());
        }}
        role="search"
        className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 lg:grid-cols-4 lg:items-end"
      >
        <Field label="État" htmlFor="filtre-statut">
          <select
            id="filtre-statut"
            value={statut}
            onChange={(e) => {
              setStatut(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">Tous</option>
            {Object.entries(STATUTS_DOCUMENT).map(([valeur, { label }]) => (
              <option key={valeur} value={valeur}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Registre" htmlFor="filtre-registre">
          <select
            id="filtre-registre"
            value={registre}
            onChange={(e) => {
              setRegistre(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">Tous</option>
            {registres.data?.map((r) => (
              <option key={r.id} value={r.code}>
                {r.libelle}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Numéro complet" htmlFor="recherche">
          <input
            id="recherche"
            type="search"
            maxLength={60}
            value={saisie}
            onChange={(e) => {
              setSaisie(e.target.value);
              if (e.target.value === "" && numero) chercher("");
            }}
            placeholder="Tel qu'imprimé sur le document"
            className={INPUT_CLASS}
          />
        </Field>
        <button type="submit" className={PRIMARY_BUTTON_CLASS}>
          <Search size={16} strokeWidth={2} aria-hidden="true" />
          Rechercher
        </button>
      </Formulaire>

      {status === "loading" && <LoadingState label="Chargement des documents…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && !data?.length && (
        <EmptyState
          message={
            numero || statut || registre
              ? "Aucun document ne correspond à ces critères."
              : "Aucun document n'a encore été produit."
          }
        />
      )}
      {status === "ready" && !!data?.length && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((d) => (
              <li key={d.id}>
                <Link
                  href={`${PAGE_DOCUMENTS}/${d.id}`}
                  className="flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block break-words font-medium text-navy">{d.numero}</span>
                    <span className="mt-1 block break-words text-sm text-navy/60">
                      {registres.data?.find((r) => r.code === d.registre)?.libelle ?? nomRegistre(d.registre)} · demandé
                      le {formatDateTime(d.demandeLe)}
                    </span>
                  </span>
                  <span className="flex-shrink-0">
                    <StatusBadge {...badgeDocument(d)} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="document(s)" />}
        </>
      )}
    </div>
  );
}
