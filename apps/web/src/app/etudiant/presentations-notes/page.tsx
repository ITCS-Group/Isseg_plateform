"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { PresentationNotes } from "@/lib/types/notes-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { PresentationCard } from "../_components/PresentationCard";

/** Notes présentées avant leur transmission à la section — GET /presentations-notes. */
export default function PresentationsNotesPage() {
  const { accessToken } = useAuthStore();
  const [message, setMessage] = useState("");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<PresentationNotes>(
    "/presentations-notes",
    { token: accessToken, limit: 10, enabled: !!accessToken },
  );

  return (
    <div>
      <PageHeader
        title="Notes à vérifier"
        description="Vos enseignants vous présentent vos notes avant de les transmettre. Elles ne sont pas encore officielles."
      />
      {message && <SuccessMessage>{message}</SuccessMessage>}

      {status === "loading" && <LoadingState label="Chargement des notes présentées…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message="Aucune note ne vous est présentée en ce moment." />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <div className="mt-4 space-y-4">
            {data.map((p) => (
              <PresentationCard
                key={p.reponseId}
                presentation={p}
                onAnswered={(texte) => {
                  setMessage(texte);
                  refetch();
                }}
              />
            ))}
          </div>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="cours" />}
        </>
      )}
    </div>
  );
}
