"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { DepotLot } from "@/lib/types/lots-notes";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { SESSION_LABELS } from "@/app/etudiant/_lib/notes";
import { ListeEtudiants } from "./NotesDuLot";

/**
 * Dépôt d'un lot publié — GET /lots-notes/:id/depot, lot et étudiants en un
 * seul appel. Chaque page lue est journalisée par l'API : aucun appel de plus.
 */
export function FicheDepot({ id, base }: { id: string; base: string }) {
  const { accessToken } = useAuthStore();
  const [page, setPage] = useState(1);
  const { data, status, error, reload } = useResource<DepotLot>(
    `/lots-notes/${encodeURIComponent(id)}/depot?page=${page}&limit=20`,
    accessToken,
  );
  const lot = data?.lot;

  return (
    <div>
      <BackLink href={base} label="Retour aux notes publiées" />
      {lot && (
        <div className="mt-3">
          <PageHeader
            title={lot.coursTitre}
            description={`${lot.coursCode}, ${lot.classeLibelle}, ${lot.anneeLibelle}, ${SESSION_LABELS[lot.session].toLowerCase()}`}
          />
        </div>
      )}
      {!lot && status === "loading" && <LoadingState label="Chargement des notes…" />}
      {!lot && status === "error" && <ErrorState message={error} onRetry={reload} />}

      {lot && (
        <section
          className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
          aria-labelledby="titre-notes"
        >
          <h2 id="titre-notes" className="text-base font-semibold text-navy">
            Notes
          </h2>
          <p className="mt-1 text-sm text-navy/60">
            Publiées le {formatDate(lot.publieLe)}.
            {lot.versionRectificative > 0 &&
              ` Rectifiées depuis (version ${lot.versionRectificative}) : les notes ci-dessous sont à jour.`}
          </p>
          {status === "loading" && <LoadingState label="Chargement des notes…" />}
          {status === "error" && <ErrorState message={error} onRetry={reload} />}
          {status === "ready" &&
            (data.data.length > 0 ? (
              <ListeEtudiants etudiants={data.data.map((e) => ({ ...e, id: e.etudiantId }))} />
            ) : (
              <EmptyState message="Aucun étudiant noté dans ce lot." />
            ))}
          <PaginationBar meta={data.meta} onPageChange={setPage} itemLabel="étudiant(s)" />
        </section>
      )}
    </div>
  );
}
