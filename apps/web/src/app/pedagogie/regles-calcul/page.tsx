"use client";

import { useState } from "react";
import Link from "next/link";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { AnneeUniversitaireResponseDto, FiliereResponseDto } from "@/lib/types/referentiels";
import type { ReglesCalcul } from "@/lib/types/regles-calcul";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { PAGE_REGLES } from "../_lib/regles-calcul";

/** Filières d'une année et présence de leurs règles de calcul. */
export default function ReglesCalculPage() {
  const { accessToken: token } = useAuthStore();
  const [choix, setChoix] = useState("");
  const annees = usePaginatedFetch<AnneeUniversitaireResponseDto>("/annees-universitaires", {
    token,
    enabled: !!token,
  });
  const anneeId = choix || annees.data?.find((a) => a.estActive)?.id || annees.data?.[0]?.id || "";
  const filieres = usePaginatedFetch<FiliereResponseDto>("/filieres", { token, enabled: !!token });
  const regles = usePaginatedFetch<ReglesCalcul>("/parametres-calcul-resultats", {
    token,
    limit: 100,
    params: { anneeId },
    enabled: !!token && !!anneeId,
  });

  const requetes = [annees, filieres, ...(anneeId ? [regles] : [])];
  const echec = requetes.find((r) => r.status === "error");
  const pret = requetes.every((r) => r.status === "ready");
  const saisies = new Set(regles.data?.map((r) => r.filiereId));

  return (
    <div>
      <PageHeader
        title="Règles de calcul"
        description="Poids des épreuves, seuil, rattrapage et mentions, par filière et par année. Sans elles, aucun résultat annuel n'est calculé."
      />
      <div className="mt-6 max-w-sm">
        <Field label="Année universitaire" htmlFor="annee">
          <select
            id="annee"
            value={anneeId}
            onChange={(e) => setChoix(e.target.value)}
            disabled={!annees.data?.length}
            className={INPUT_CLASS}
          >
            {!annees.data?.length && <option value="">Aucune année</option>}
            {annees.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.libelle}
                {a.estActive ? " (active)" : ""}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {echec && <ErrorState message={echec.error} onRetry={echec.refetch} />}
      {!echec && !pret && <LoadingState label="Chargement des filières…" />}
      {pret && !anneeId && <EmptyState message="Aucune année universitaire n'est enregistrée." />}
      {pret && anneeId && !filieres.data?.length && <EmptyState message="Aucune filière n'est enregistrée." />}
      {pret && anneeId && !!filieres.data?.length && (
        <>
          <ul className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {filieres.data.map((f) => (
              <li key={f.id} className="min-w-0">
                <Link
                  href={`${PAGE_REGLES}/${f.id}/${anneeId}`}
                  className="block h-full rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words font-medium text-navy">{f.nom}</span>
                    {saisies.has(f.id) ? (
                      <StatusBadge label="Saisies" className="bg-status-green/10 text-status-green" />
                    ) : (
                      <StatusBadge label="À saisir" className="bg-status-orange/10 text-status-orange" />
                    )}
                  </span>
                  <span className="mt-1 block font-mono text-xs text-navy/60">{f.code}</span>
                </Link>
              </li>
            ))}
          </ul>
          {filieres.meta && filieres.meta.totalPages > 1 && (
            <PaginationBar meta={filieres.meta} onPageChange={filieres.setPage} itemLabel="filière(s)" />
          )}
        </>
      )}
    </div>
  );
}
