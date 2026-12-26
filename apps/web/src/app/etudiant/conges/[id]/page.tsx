"use client";

import { useAuthStore } from "@/lib/auth";
import type { CongeDetail } from "@/lib/types/conges-etudiant";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "../../_components/Etapes";
import { PiecesJointes } from "@/components/PiecesJointes";
import { CONGE_BADGES, libelleMotif, periodeConge } from "../../_lib/conges";

/** Étapes du circuit CONGE_ACADEMIQUE (apps/api/src/circuits/circuits.definitions.ts). */
const ETAPES_EN_COURS: Record<string, string> = {
  AVIS_SCOLARITE: "La Scolarité doit donner son avis. La décision sera prise ensuite.",
  DECISION: "La Scolarité a donné son avis. La décision est attendue.",
};

function etapes(c: CongeDetail): { label: string; le: string }[] {
  return [
    { label: "Demande soumise par la Scolarité", le: c.soumisLe ?? c.createdAt },
    ...(c.decideLe ? [{ label: c.statut === "ACCORDE" ? "Congé accordé" : "Congé refusé", le: c.decideLe }] : []),
    ...(c.annuleLe ? [{ label: "Demande annulée", le: c.annuleLe }] : []),
  ];
}

/** Une demande de congé et son avancement — GET /conges-academiques/:id (lien des notifications). */
export default function CongePage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const { data: c, status, error, reload } = useResource<CongeDetail>(
    `/conges-academiques/${params.id}`,
    accessToken,
  );
  const etapeEnCours = c?.circuit?.etapeEnCours;
  const reponse = c?.commentaireDecision ?? c?.motifAnnulation;

  return (
    <div>
      <BackLink href="/etudiant/conges" label="Retour aux congés" />
      {status === "loading" && <LoadingState label="Chargement de la demande…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && c && (
        <div className="mt-3">
          <PageHeader
            title={`Congé : ${libelleMotif(c.motif).toLowerCase()}`}
            description={periodeConge(c)}
            action={<StatusBadge {...CONGE_BADGES[c.statut]} />}
          />
          {c.statut === "EN_INSTRUCTION" && (
            <p className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy">
              {(etapeEnCours && ETAPES_EN_COURS[etapeEnCours]) ?? "La demande est en cours d'examen."}
            </p>
          )}
          {reponse && (
            <div className="mt-4 rounded-2xl border border-navy/20 bg-white p-4 text-sm text-navy">
              <p className="font-medium">
                {c.commentaireDecision ? "Commentaire de la décision" : "Motif de l'annulation"}
              </p>
              <p className="mt-1 whitespace-pre-line break-words">{reponse}</p>
            </div>
          )}
          <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
            <dl>
              <DetailItem label="Exposé de la demande">
                <span className="whitespace-pre-line">{c.justification}</span>
              </DetailItem>
            </dl>
          </section>
          {c.pieces.length > 0 && <PiecesJointes pieces={c.pieces} />}
          <Etapes etapes={etapes(c)} />
        </div>
      )}
    </div>
  );
}
