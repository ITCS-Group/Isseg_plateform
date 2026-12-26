"use client";

import { useState } from "react";
import { PiecesJointes } from "@/components/PiecesJointes";
import { useAuthStore } from "@/lib/auth";
import type { MemoireSuiviDetail } from "@/lib/types/memoires";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { ManuscritSection } from "@/app/etudiant/_components/ManuscritSection";
import { SoutenanceMemoire } from "@/app/etudiant/_components/SoutenanceMemoire";
import { ACTION_MEMOIRE_LABELS, estEnCours } from "@/app/etudiant/_lib/memoire";
import { badgeSuivi, peutSaisirResultat, ROLES_GESTION_MEMOIRES, SUITE_MEMOIRE } from "../_lib/memoires";
import { ActionsMemoire } from "./ActionsMemoire";
import { AvisEncadrant } from "./AvisEncadrant";

/**
 * Mémoire d'un étudiant et son avancement — GET /memoires/:id —, avec l'action
 * que l'API ouvre au compte : gestion, ou avis de l'encadrant.
 */
export function FicheMemoire({ id, page }: { id: string; page: string }) {
  const { user, accessToken } = useAuthStore();
  const {
    data: m,
    status,
    error,
    reload,
    setData,
  } = useResource<MemoireSuiviDetail>(`/memoires/${encodeURIComponent(id)}`, accessToken);
  const [succes, setSucces] = useState("");
  const retour = <BackLink href={page} label="Retour aux mémoires" />;

  if (!m || !user) {
    return (
      <div>
        {retour}
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du mémoire…" />
        )}
      </div>
    );
  }

  const gestion = ROLES_GESTION_MEMOIRES.some((r) => user.roles.includes(r));
  const procesVerbaux = m.pieces
    .filter((p) => p.type === "PROCES_VERBAL")
    .map((p) => ({ ...p, ajouteLe: p.ajouteeLe }));
  const avisAttendu = m.estEncadrant && m.statut === "DEPOSE";
  const resultatAttendu = gestion && peutSaisirResultat(m);
  const suite = avisAttendu
    ? "Le manuscrit attend votre lecture et votre avis."
    : resultatAttendu
      ? "L'heure de la soutenance est passée : le résultat du jury reste à enregistrer."
      : SUITE_MEMOIRE[m.statut];
  const actions = {
    memoire: m,
    refreshing: status === "loading",
    onRefresh: () => {
      setSucces("");
      reload();
    },
    /** Reçoit le mémoire renvoyé par l'API après l'action. */
    onDone: (message: string, suivant: MemoireSuiviDetail) => {
      setSucces(message);
      setData(suivant);
    },
  };

  return (
    <div>
      {retour}
      <div className="mt-3">
        <PageHeader
          title={m.sujet}
          description={`${m.filiere}, ${m.annee}`}
          action={<StatusBadge {...badgeSuivi(m.statut, gestion, avisAttendu || resultatAttendu)} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {suite && (
        <p className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy/70">{suite}</p>
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <DetailItem label="Étudiant">
            {m.etudiant.prenom} {m.etudiant.nom}
            <span className="block text-xs text-navy/60">{m.etudiant.matricule ?? "Sans matricule"}</span>
          </DetailItem>
          <DetailItem label="Encadrant">
            {m.encadrant ? `${m.encadrant.prenom} ${m.encadrant.nom}` : "Pas encore désigné"}
          </DetailItem>
          {!m.encadrant && m.encadrantSouhaite && (
            <DetailItem label="Encadrant souhaité">{m.encadrantSouhaite}</DetailItem>
          )}
          {m.coEncadrant && <DetailItem label="Co-encadrant">{m.coEncadrant}</DetailItem>}
          <div className="min-w-0 md:col-span-2">
            <DetailItem label="Problématique">
              <span className="whitespace-pre-line">{m.problematique ?? "Non renseignée"}</span>
            </DetailItem>
          </div>
        </dl>
      </section>

      {(m.statut === "PROGRAMME" || m.statut === "SOUTENU") && <SoutenanceMemoire memoire={m} />}
      {m.pieces.some((p) => p.type === "MANUSCRIT") && <ManuscritSection memoire={m} />}
      {procesVerbaux.length > 0 && <PiecesJointes titre="Procès-verbal du jury" pieces={procesVerbaux} />}

      {avisAttendu && <AvisEncadrant {...actions} />}
      {gestion && estEnCours(m) && <ActionsMemoire {...actions} />}

      <Etapes
        etapes={m.historique.map((e) => ({ label: ACTION_MEMOIRE_LABELS[e.action], le: e.date, detail: e.motif }))}
      />
    </div>
  );
}
