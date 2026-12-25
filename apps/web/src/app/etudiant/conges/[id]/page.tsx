"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { telechargerFichier } from "@/lib/fichiers";
import type { CongeDetail, PieceConge } from "@/lib/types/conges-etudiant";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage, useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "../../_components/Etapes";
import { CONGE_BADGES, libelleMotif, periodeConge } from "../../_lib/conges";
import { formatTaille } from "../../_lib/memoire";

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

function Pieces({ pieces }: { pieces: PieceConge[] }) {
  const { accessToken } = useAuthStore();
  const [enCours, setEnCours] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function telecharger(piece: PieceConge) {
    if (!accessToken) return;
    setEnCours(piece.fichierId);
    setError("");
    try {
      await telechargerFichier(piece.fichierId, piece.nomOriginal, accessToken);
    } catch (e) {
      setError(mutationErrorMessage(e));
    } finally {
      setEnCours(null);
    }
  }

  return (
    <section
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-pieces"
    >
      <h2 id="titre-pieces" className="text-base font-semibold text-navy">
        Justificatifs
      </h2>
      <ul className="mt-3 divide-y divide-navy/5">
        {pieces.map((p) => (
          <li
            key={p.fichierId}
            className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="break-all text-sm font-medium text-navy">{p.nomOriginal}</p>
              <p className="text-xs text-navy/60">
                Ajouté le {formatDateTime(p.ajouteLe)} · {formatTaille(p.taille)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => telecharger(p)}
              disabled={enCours !== null}
              aria-label={`Télécharger ${p.nomOriginal}`}
              className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
            >
              <Download size={16} strokeWidth={1.75} aria-hidden="true" />
              {enCours === p.fichierId ? "Téléchargement…" : "Télécharger"}
            </button>
          </li>
        ))}
      </ul>
      {error && <ErrorState message={error} />}
    </section>
  );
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
          {c.pieces.length > 0 && <Pieces pieces={c.pieces} />}
          <Etapes etapes={etapes(c)} />
        </div>
      )}
    </div>
  );
}
