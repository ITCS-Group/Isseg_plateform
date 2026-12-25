"use client";

import { useAuthStore } from "@/lib/auth";
import type { LotNotes, ReponseEtudiant } from "@/lib/types/lots-notes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { DetailItem } from "@/app/bibliotheque/_components/ui";

/** Contestations et réponses de l'enseignant — GET /lots-notes/:id/presentation. */
function Contestations({ lotId }: { lotId: string }) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ReponseEtudiant>(
    `/lots-notes/${lotId}/presentation`,
    { token: accessToken, limit: 10, params: { reponse: "CONTESTE" }, enabled: !!accessToken },
  );
  if (status === "loading") return <LoadingState label="Chargement des contestations…" />;
  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  return (
    <>
      <h3 className="mt-4 text-sm font-semibold text-navy">Contestations</h3>
      <ul className="mt-2 space-y-3">
        {data?.map((r) => (
          <li key={r.reponseId} className="rounded-xl border border-navy/10 bg-page p-3 text-sm text-navy">
            <p className="break-words font-medium">
              {r.prenom} {r.nom}
              <span className="font-normal text-navy/60">, {r.matricule ?? "sans matricule"}</span>
            </p>
            <p className="mt-1 whitespace-pre-line break-words">{r.motif}</p>
            <p className="mt-2 whitespace-pre-line break-words text-navy/70">
              {r.traitement ? `Réponse de l'enseignant : ${r.traitement}` : "L'enseignant n'a pas encore répondu."}
            </p>
          </li>
        ))}
      </ul>
      {meta && meta.totalPages > 1 && (
        <PaginationBar meta={meta} onPageChange={setPage} itemLabel="contestation(s)" />
      )}
    </>
  );
}

/** Bilan de la dernière présentation des notes aux étudiants. */
export function PresentationDuLot({ lot }: { lot: LotNotes }) {
  const p = lot.presentation;
  if (!p) return null;
  return (
    <section
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-presentation"
    >
      <h2 id="titre-presentation" className="text-base font-semibold text-navy">
        Présentation aux étudiants
      </h2>
      <p className="mt-1 text-sm text-navy/60">
        Ouverte le {formatDate(p.ouverteLe)},{" "}
        {p.clotureeLe ? `close le ${formatDate(p.clotureeLe)}` : `réponses attendues avant le ${formatDate(p.echeance)}`}.
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-4">
        <DetailItem label="Étudiants">{p.nombreEtudiants}</DetailItem>
        <DetailItem label="Notes validées">{p.nombreValidees}</DetailItem>
        <DetailItem label="Contestées">{p.nombreContestees}</DetailItem>
        <DetailItem label="Sans réponse">
          {p.nombreSansReaction ?? p.nombreEtudiants - p.nombreValidees - p.nombreContestees}
        </DetailItem>
      </dl>
      {p.nombreContestees > 0 && <Contestations lotId={lot.id} />}
    </section>
  );
}
