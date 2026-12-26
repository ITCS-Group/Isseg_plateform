"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { Annonce } from "@/lib/types/diffusions";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { AccusesDiffusion } from "@/app/courrier/_components/AccusesDiffusion";
import { direCible } from "@/app/courrier/_lib/diffusions";
import { AnnonceForm } from "./_components/AnnonceForm";

function suivi({ requiertAccuse, compteurs: { destinataires, lues, accusees } }: Annonce): string {
  return requiertAccuse
    ? `Accusés reçus : ${accusees} sur ${destinataires}`
    : `Lue par ${lues} sur ${destinataires}, sans accusé demandé`;
}

/** Annonces envoyées, leur suivi et l'envoi d'une nouvelle — GET /diffusions. */
export default function AnnoncesPage() {
  const { accessToken, user } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Annonce>("/diffusions", {
    token: accessToken,
    limit: 20,
    enabled: !!accessToken,
  });
  const [saisie, setSaisie] = useState(false);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [succes, setSucces] = useState("");

  function terminer(a: Annonce) {
    setSaisie(false);
    setSucces(`Annonce envoyée à ${a.compteurs.destinataires} destinataire(s).`);
    setPage(1);
    refetch();
  }

  return (
    <div>
      <PageHeader
        title="Annonces envoyées"
        description={
          user?.roles.includes("ADMIN")
            ? "Annonces et actes diffusés par tous les comptes."
            : "Vos annonces et les actes que vous avez diffusés."
        }
      />
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {!saisie && (
          <button
            type="button"
            onClick={() => {
              setSucces("");
              setSaisie(true);
            }}
            className={PRIMARY_BUTTON_CLASS}
          >
            Nouvelle annonce
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setSucces("");
            refetch();
          }}
          disabled={status === "loading"}
          className={SECONDARY_BUTTON_CLASS}
        >
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
          Actualiser la liste
        </button>
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {saisie && <AnnonceForm annonces={data ?? []} onDone={terminer} onCancel={() => setSaisie(false)} />}

      {status === "loading" && !data && <LoadingState label="Chargement des annonces…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {data?.length === 0 && <EmptyState message="Aucune annonce envoyée." />}
      {data && data.length > 0 && (
        <>
          <ul className="mt-4 space-y-3">
            {data.map((a) => (
              <li key={a.id} className="rounded-2xl border border-navy/10 bg-white p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-words font-medium text-navy">{a.titre}</p>
                    <p className="mt-1 break-words text-xs text-navy/60">
                      {direCible(a)} · Envoyée le {formatDateTime(a.createdAt)}
                    </p>
                    <p className="mt-1 text-sm text-navy/70">{suivi(a)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOuverte(ouverte === a.id ? null : a.id)}
                    aria-expanded={ouverte === a.id}
                    className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
                  >
                    {ouverte === a.id ? "Masquer le détail" : "Voir le détail"}
                  </button>
                </div>
                {ouverte === a.id && (
                  <>
                    <p className="mt-3 whitespace-pre-line break-words text-sm text-navy">{a.message}</p>
                    <AccusesDiffusion chemin={`/diffusions/${a.id}`} accuseDemande={a.requiertAccuse} />
                  </>
                )}
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="annonce(s)" />}
        </>
      )}
    </div>
  );
}
