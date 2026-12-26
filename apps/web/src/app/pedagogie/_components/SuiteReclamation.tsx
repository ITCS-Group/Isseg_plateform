"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { CorrectionNotes } from "@/lib/types/corrections-notes";
import type { ReclamationInstruite } from "@/lib/types/notes-etudiant";
import type { Paginated } from "@/lib/pagination";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { LinkButton } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { lienCorrection, lienDemandeCorrection, ROLES_DEMANDE_CORRECTION } from "../_lib/corrections";

/** Miroir de la limite de PaginationDto (API). */
const LIMITE_API = 100;

/**
 * Suite d'une réclamation fondée : la correction à demander, ou la dernière
 * demandée. L'API ne filtre les corrections que par lot, les plus récentes d'abord.
 */
export function SuiteReclamation({ reclamation }: { reclamation: ReclamationInstruite }) {
  const { user, accessToken } = useAuthStore();
  const { data, status, error, reload } = useResource<Paginated<CorrectionNotes>>(
    `/corrections-notes?lotId=${reclamation.lotId}&limit=${LIMITE_API}`,
    accessToken,
  );
  const derniere = data?.data.find((c) => c.reclamationId === reclamation.id);
  const demande = ROLES_DEMANDE_CORRECTION.some((r) => user?.roles.includes(r));

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-suite">
      <h2 id="titre-suite" className="text-base font-semibold text-navy">
        Correction des notes
      </h2>
      {status === "loading" && <LoadingState label="Recherche d'une demande de correction…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && (
        <>
          <p className="mt-1 text-sm text-navy/70">
            {!derniere
              ? "Les notes n'ont pas encore changé : aucune correction n'est demandée."
              : derniere.statut === "REFUSEE"
                ? "La correction demandée a été refusée. Les notes n'ont pas changé."
                : "Une correction est demandée. Les notes changeront si le directeur général l'approuve."}{" "}
            {derniere && (
              <Link
                href={lienCorrection(derniere.id, false)}
                className="font-medium text-navy underline underline-offset-2"
              >
                Voir la demande
              </Link>
            )}
          </p>
          {demande && derniere?.statut !== "EN_ATTENTE" && (
            <div className="mt-4">
              <LinkButton href={lienDemandeCorrection(reclamation.lotId, false, reclamation.id)}>
                {derniere ? "Faire une nouvelle demande" : "Demander la correction"}
              </LinkButton>
            </div>
          )}
        </>
      )}
    </section>
  );
}
