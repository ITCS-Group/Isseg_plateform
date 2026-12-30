"use client";

import { formatDate, formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { DetailItem, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { InterventionResponseDto, RequeteResponseDto } from "@/lib/types/support-it";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import {
  API_REQUETES,
  attenteIntervention,
  badgeRequete,
  NATURE_LABELS,
  PAGE_ASSISTANCE,
  SOUS_SERVICE_LABELS,
  voitCellesDesAutres,
} from "../_lib/assistance";

/** Suivi d'une requête — GET /requetes/:id et ses interventions. Lecture seule : le traitement se fait dans /it. */
export default function RequetePage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const chemin = `${API_REQUETES}/${encodeURIComponent(params.id)}`;
  const { data: r, status, error, reload } = useResource<RequeteResponseDto>(chemin, accessToken);
  const interventions = usePaginatedFetch<InterventionResponseDto>(`${chemin}/interventions`, {
    token: accessToken,
    limit: 20,
    enabled: !!accessToken && !!r,
  });

  if (!r) {
    return (
      <div>
        <BackLink href={PAGE_ASSISTANCE} label="Retour aux requêtes" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement de la requête…" />
        )}
      </div>
    );
  }

  const envoi = `Envoyée le ${formatDate(r.dateOuverture)}`;

  return (
    <div>
      <BackLink href={PAGE_ASSISTANCE} label="Retour aux requêtes" />
      <div className="mt-3">
        <PageHeader
          title={NATURE_LABELS[r.nature]}
          description={
            voitCellesDesAutres(user?.roles ?? []) ? `${envoi} par ${r.demandeurPrenom} ${r.demandeurNom}` : envoi
          }
          action={<StatusBadge {...badgeRequete(r.statut)} />}
        />
      </div>

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Demande">
        <p className="whitespace-pre-line break-words text-sm text-navy">{r.description}</p>
        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DetailItem label="Service chargé de la requête">{SOUS_SERVICE_LABELS[r.sousServiceCible]}</DetailItem>
          {r.priseEnChargeLe && (
            <DetailItem label="Prise en charge">
              {formatDateTime(r.priseEnChargeLe)}
              {r.priseEnChargePar && `, par ${r.priseEnChargePar.prenom} ${r.priseEnChargePar.nom}`}
            </DetailItem>
          )}
          {r.technicien && (
            <DetailItem label="Technicien">
              {r.technicien.prenom} {r.technicien.nom}
            </DetailItem>
          )}
          {r.dateCloture && <DetailItem label="Clôturée le">{formatDateTime(r.dateCloture)}</DetailItem>}
        </dl>
      </section>

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-interventions">
        <h2 id="titre-interventions" className="text-base font-semibold text-navy">
          Interventions
        </h2>
        {interventions.status === "loading" && <LoadingState label="Chargement des interventions…" />}
        {interventions.status === "error" && (
          <ErrorState message={interventions.error} onRetry={interventions.refetch} />
        )}
        {interventions.status === "ready" && interventions.data?.length === 0 && (
          <EmptyState message={attenteIntervention(r)} />
        )}
        {interventions.status === "ready" && interventions.data && interventions.data.length > 0 && (
          <>
            <ul className="mt-3 space-y-3">
              {interventions.data.map((i) => (
                <li key={i.id} className="border-l-2 border-navy/10 pl-3">
                  <p className="whitespace-pre-line break-words text-sm text-navy">{i.compteRendu}</p>
                  <p className="mt-0.5 text-xs text-navy/60">
                    {i.technicienPrenom} {i.technicienNom}, {formatDateTime(i.date)}
                  </p>
                </li>
              ))}
            </ul>
            {interventions.meta && (
              <PaginationBar
                meta={interventions.meta}
                onPageChange={interventions.setPage}
                itemLabel="intervention(s)"
              />
            )}
          </>
        )}
      </section>
    </div>
  );
}
