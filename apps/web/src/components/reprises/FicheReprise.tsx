"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { Reprise } from "@/lib/types/abandons";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { RepriseActions } from "./RepriseActions";
import { badgeReprise, etapesReprise } from "./reprises";

/** Demande de reprise pour un service du circuit — GET /circuits/instances/:id. */
export function FicheReprise({ id, base }: { id: string; base: string }) {
  const { user, accessToken } = useAuthStore();
  const { data: r, status, error, reload } = useResource<Reprise>(
    `/circuits/instances/${encodeURIComponent(id)}`,
    accessToken,
  );
  const [succes, setSucces] = useState("");

  return (
    <div>
      <BackLink href={base} label="Retour aux reprises" />
      {!r && status === "loading" && <LoadingState label="Chargement de la demande…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {/* La fiche reste affichée pendant une relecture. */}
      {r && user && (
        <>
          <div className="mt-3">
            <PageHeader title={r.objet} action={<StatusBadge {...badgeReprise(r)} />} />
          </div>
          <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
          <RepriseActions
            reprise={r}
            user={user}
            onDone={(message) => {
              setSucces(message);
              void reload();
            }}
            onRefresh={() => {
              setSucces("");
              void reload();
            }}
            refreshing={status === "loading"}
          />
          <Etapes etapes={etapesReprise(r)} />
        </>
      )}
    </div>
  );
}
