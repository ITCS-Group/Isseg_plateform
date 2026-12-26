"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { RegistreNumerotation } from "@/lib/types/registres";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { CreationRegistre } from "./_components/CreationRegistre";
import { RegistreCarte } from "./_components/RegistreCarte";
import { REGISTRES_ATTENDUS } from "./_lib/registres";

/** Registres de numérotation : ceux qui manquent, puis ceux en place — GET /registres-numerotation. */
export default function RegistresPage() {
  const { accessToken } = useAuthStore();
  // 100 par page, le maximum de l'API : la liste entière sert à repérer les registres manquants.
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<RegistreNumerotation>(
    "/registres-numerotation",
    { token: accessToken, limit: 100, enabled: !!accessToken },
  );
  const [saisie, setSaisie] = useState<string | null>(null);
  const [succes, setSucces] = useState("");

  const existants = data ?? [];
  const manquants =
    data && meta && meta.totalPages <= 1
      ? REGISTRES_ATTENDUS.filter((a) => !existants.some((r) => r.code === a.code))
      : [];

  function termine(message: string) {
    setSucces(message);
    refetch();
  }

  return (
    <div className="min-w-0 p-4 md:p-6">
      <PageHeader
        title="Registres de numérotation"
        description="Chaque document officiel, courrier ou dossier financier reçoit un numéro tiré de son registre."
      />
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "loading" && !data && <LoadingState label="Chargement des registres…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}

      {manquants.length > 0 && (
        <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-manquants">
          <h2 id="titre-manquants" className="text-base font-semibold text-navy">
            À créer ({manquants.length})
          </h2>
          <p className="mt-1 text-sm text-navy/60">
            Sans son registre, l&rsquo;opération indiquée est refusée. Fixez les préfixes avec les services concernés :
            ils ne se modifient plus ensuite.
          </p>
          <ul className="mt-3 divide-y divide-navy/5">
            {manquants.map((a) => (
              <li key={a.code} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-navy">{a.libelle}</p>
                    <p className="text-xs text-navy/60">{a.sert}</p>
                  </div>
                  {saisie !== a.code && (
                    <button
                      type="button"
                      onClick={() => {
                        setSucces("");
                        setSaisie(a.code);
                      }}
                      aria-label={`Créer le registre ${a.libelle}`}
                      className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
                    >
                      Créer
                    </button>
                  )}
                </div>
                {saisie === a.code && (
                  <CreationRegistre
                    attendu={a}
                    existants={existants}
                    onDone={(message) => {
                      setSaisie(null);
                      termine(message);
                    }}
                    onCancel={() => {
                      setSaisie(null);
                      // Après une réponse perdue, le registre existe peut-être déjà.
                      refetch();
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && (
        <section className="mt-6" aria-labelledby="titre-registres">
          <h2 id="titre-registres" className="text-base font-semibold text-navy">
            En place
          </h2>
          {existants.length === 0 ? (
            <p className="mt-2 text-sm text-navy/60">Aucun registre pour le moment.</p>
          ) : (
            <ul className="mt-3 space-y-3" aria-busy={status === "loading"}>
              {existants.map((r) => (
                <RegistreCarte key={r.id} registre={r} onDone={termine} />
              ))}
            </ul>
          )}
          {meta && meta.totalPages > 1 && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="registre(s)" />}
        </section>
      )}
    </div>
  );
}
