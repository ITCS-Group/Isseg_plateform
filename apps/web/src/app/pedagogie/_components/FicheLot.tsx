"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { LotNotesDetail } from "@/lib/types/lots-notes";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { SESSION_LABELS } from "@/app/etudiant/_lib/notes";
import {
  aFaire,
  attenduDe,
  badgeLot,
  etapeDuTitulaire,
  libelleDecision,
  PAGE_LOTS,
  PAGE_LOTS_ENSEIGNANT,
} from "../_lib/lots-notes";
import { CorrectionsDuLot } from "./CorrectionsDuLot";
import { DecisionLot } from "./DecisionLot";
import { NotesDuLot } from "./NotesDuLot";
import { PresentationDuLot } from "./PresentationDuLot";

const LIEN = "font-medium text-navy underline underline-offset-2";

/**
 * Lot de notes, son historique et l'action de l'étape en cours —
 * GET /lots-notes/:id. Commune à l'enseignant titulaire (`enseignant`) et aux
 * validateurs. La fiche reste affichée pendant une actualisation.
 */
export function FicheLot({ id, enseignant = false }: { id: string; enseignant?: boolean }) {
  const { user, accessToken } = useAuthStore();
  const {
    data: lot,
    status,
    error,
    reload,
    setData,
  } = useResource<LotNotesDetail>(`/lots-notes/${encodeURIComponent(id)}`, accessToken);
  const [succes, setSucces] = useState("");

  const retour = enseignant ? (
    <BackLink href={PAGE_LOTS_ENSEIGNANT} label="Retour au suivi des notes" />
  ) : (
    <BackLink href={PAGE_LOTS} label="Retour aux notes à valider" />
  );

  if (!lot || !user) {
    return (
      <div>
        {retour}
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement des notes…" />
        )}
      </div>
    );
  }

  const etape = lot.etapeCourante;
  const agit = aFaire(etape, user.roles, enseignant);
  const attendu = attenduDe(etape);
  const derniere = lot.decisions[lot.decisions.length - 1];

  return (
    <div>
      {retour}
      <div className="mt-3">
        <PageHeader
          title={lot.coursTitre}
          description={`${lot.coursCode}, ${lot.classeLibelle}, ${lot.anneeLibelle}, ${SESSION_LABELS[lot.session].toLowerCase()}`}
          action={<StatusBadge {...badgeLot(etape, agit)} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      {agit && derniere && derniere.decision !== "APPROUVE" && (
        <div className="mt-4 rounded-2xl border border-status-orange/30 bg-status-orange/5 p-4 text-sm text-navy">
          <p className="font-medium">{libelleDecision(derniere.etape, derniere.decision)}</p>
          <p className="mt-1 whitespace-pre-line break-words">{derniere.motif}</p>
        </div>
      )}

      <NotesDuLot lot={lot} enseignant={enseignant} />
      {etape === "PUBLIE" && <CorrectionsDuLot lotId={lot.id} enseignant={enseignant} />}
      {enseignant && etape === "SAISIE_ENSEIGNANT" && (
        <p className="mt-2 text-sm text-navy/60">
          Une note à changer ou à ajouter ?{" "}
          <Link
            href={`/enseignant/cours/${lot.coursClasseId}?annee=${lot.anneeId}&session=${lot.session}`}
            className={LIEN}
          >
            Reprendre la saisie
          </Link>
        </p>
      )}
      <PresentationDuLot lot={lot} enseignant={enseignant} />

      {agit ? (
        <DecisionLot
          lot={lot}
          refreshing={status === "loading"}
          onRefresh={() => {
            setSucces("");
            reload();
          }}
          onDone={(message, suivant) => {
            setSucces(message);
            setData(suivant);
          }}
        />
      ) : (
        attendu && (
          <p className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy/70">
            Ces notes attendent {attendu}.
            {etapeDuTitulaire(etape) && user.roles.includes("ENSEIGNANT") && (
              <>
                {" "}
                Si c&rsquo;est votre cours,{" "}
                <Link href={`${PAGE_LOTS_ENSEIGNANT}/${lot.id}`} className={LIEN}>
                  ouvrez-les dans l&rsquo;espace enseignant
                </Link>
                .
              </>
            )}
          </p>
        )
      )}

      {lot.decisions.length > 0 && (
        <Etapes
          etapes={lot.decisions.map((d) => ({
            label: libelleDecision(d.etape, d.decision),
            le: d.decidedAt,
            detail: [`Par ${d.approbateurPrenom} ${d.approbateurNom}`, d.motif].filter(Boolean).join("\n"),
          }))}
        />
      )}
    </div>
  );
}
