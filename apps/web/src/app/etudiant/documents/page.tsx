"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { DemandeDocument, Diplome } from "@/lib/types/documents-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { LinkButton, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { badgeDemande, DIPLOME_BADGES } from "../_lib/documents";

const LIGNE_CLASS =
  "flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30 sm:flex-row sm:items-start sm:justify-between";

function MesDemandes() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<DemandeDocument>(
    "/demandes-documents/mes-demandes",
    { token: accessToken, limit: 10, enabled: !!accessToken },
  );
  return (
    <section className="mt-6" aria-labelledby="titre-demandes">
      <h2 id="titre-demandes" className="text-base font-semibold text-navy">
        Mes demandes
      </h2>
      {status === "loading" && <LoadingState label="Chargement de vos demandes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Vous n'avez aucune demande de document." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-3 space-y-3">
            {data.map((d) => (
              <li key={d.id}>
                <Link href={`/etudiant/documents/${d.id}`} className={LIGNE_CLASS}>
                  <div className="min-w-0">
                    <p className="break-words font-medium text-navy">{d.libelleType}</p>
                    <p className="mt-1 text-sm text-navy/60">
                      {d.anneeLibelle}
                      {d.document && ` · ${d.document.numero}`}
                    </p>
                    <p className="mt-1 text-xs text-navy/60">
                      {d.parEtudiant ? "Déposée" : "Enregistrée par la Scolarité"} le {formatDateTime(d.createdAt)}
                    </p>
                  </div>
                  <div className="flex-shrink-0">
                    <StatusBadge {...badgeDemande(d)} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="demande(s)" />}
        </>
      )}
    </section>
  );
}

function MesDiplomes() {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Diplome>("/diplomes/mes-diplomes", {
    token: accessToken,
    limit: 10,
    enabled: !!accessToken,
  });
  return (
    <section className="mt-8" aria-labelledby="titre-diplomes">
      <h2 id="titre-diplomes" className="text-base font-semibold text-navy">
        Mes diplômes
      </h2>
      {status === "loading" && <LoadingState label="Chargement de vos diplômes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message="Aucun diplôme. La Scolarité l'élabore, vous n'avez pas de demande à faire ici." />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-3 space-y-3">
            {data.map((d) => (
              <li key={d.id}>
                <Link href={`/etudiant/diplomes/${d.id}`} className={LIGNE_CLASS}>
                  <div className="min-w-0">
                    <p className="break-words font-medium text-navy">{d.intitule}</p>
                    <p className="mt-1 text-sm text-navy/60">
                      {d.anneeLibelle}
                      {d.document && ` · ${d.document.numero}`}
                    </p>
                  </div>
                  <div className="flex-shrink-0">
                    <StatusBadge {...DIPLOME_BADGES[d.statut]} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {meta && meta.totalPages > 1 && (
            <PaginationBar meta={meta} onPageChange={setPage} itemLabel="diplôme(s)" />
          )}
        </>
      )}
    </section>
  );
}

/** Demandes de documents officiels et diplômes de l'étudiant connecté. */
export default function DocumentsPage() {
  return (
    <div>
      <PageHeader
        title="Documents officiels"
        description="Attestations, certificat de scolarité et diplômes."
        action={<LinkButton href="/etudiant/documents/nouveau">Demander un document</LinkButton>}
      />
      <MesDemandes />
      <MesDiplomes />
    </div>
  );
}
