"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { PRIMARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { BADGE_A_FAIRE } from "@/components/diplomes/signataire";
import { useAuthStore } from "@/lib/auth";
import type { Consommable } from "@/lib/types/laboratoires";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { ConsommableForm } from "../../../_components/ConsommableForm";
import { useLaboratoire } from "../../../_components/LaboratoireCourant";
import { Recherche } from "../../../_components/Recherche";
import { API_LABORATOIRES, formatQuantite, pageLaboratoire } from "../../../_lib/laboratoires";

/** Consommables et stock restant — GET /laboratoires/:id/consommables. */
export default function ConsommablesPage() {
  const { accessToken } = useAuthStore();
  const router = useRouter();
  const { laboratoire: l, recharger } = useLaboratoire();
  const [q, setQ] = useState("");
  const [sousSeuil, setSousSeuil] = useState(false);
  const [ajout, setAjout] = useState(false);
  const page = (id: string) => `${pageLaboratoire(l.id)}/consommables/${id}`;
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Consommable>(
    `${API_LABORATOIRES}/${l.id}/consommables`,
    {
      token: accessToken,
      limit: 20,
      params: { ...(q && { q }), ...(sousSeuil && { sousSeuil: "true" }) },
      enabled: !!accessToken,
    },
  );

  return (
    <section className="mt-6" aria-labelledby="titre-consommables">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titre-consommables" className="text-base font-semibold text-navy">
          Consommables
        </h2>
        {l.peutSaisir && !ajout && (
          <button type="button" onClick={() => setAjout(true)} className={PRIMARY_BUTTON_CLASS}>
            Ajouter un consommable
          </button>
        )}
      </div>
      {ajout && (
        <ConsommableForm
          laboratoireId={l.id}
          onDone={(c) => {
            recharger();
            // Sa page : la première entrée en stock s'y saisit aussitôt.
            router.push(page(c.id));
          }}
          onCancel={() => setAjout(false)}
        />
      )}

      <div className="mt-3 rounded-2xl border border-navy/10 bg-white p-4">
        <Recherche
          q={q}
          onChange={(valeur) => {
            setQ(valeur);
            setPage(1);
          }}
        />
        <label className="mt-3 flex items-center gap-2 text-sm text-navy">
          <input
            type="checkbox"
            checked={sousSeuil}
            onChange={(e) => {
              setSousSeuil(e.target.checked);
              setPage(1);
            }}
            className="h-4 w-4 accent-navy"
          />
          Seulement les stocks bas
        </label>
      </div>

      {status === "loading" && <LoadingState label="Chargement des consommables…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={q || sousSeuil ? "Aucun consommable ne correspond." : "Aucun consommable enregistré."} />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-navy/5 rounded-2xl border border-navy/10 bg-white">
            {data.map((c) => (
              <li key={c.id}>
                <Link href={page(c.id)} className="flex flex-wrap items-center justify-between gap-2 p-4 hover:bg-page">
                  <span className="min-w-0 break-words text-sm font-medium text-navy">{c.designation}</span>
                  <span className="flex flex-shrink-0 items-center gap-2 text-sm text-navy">
                    {c.sousSeuil && <StatusBadge label="Stock bas" className={BADGE_A_FAIRE} />}
                    {formatQuantite(c.stock, c.unite)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="consommable(s)" />}
        </>
      )}
    </section>
  );
}
