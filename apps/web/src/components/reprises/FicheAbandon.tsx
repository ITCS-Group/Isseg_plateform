"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { AbandonDetail, Reprise } from "@/lib/types/abandons";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import {
  DetailItem,
  PRIMARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { RepriseActions } from "./RepriseActions";
import { ABANDON_BADGES, etapesAbandon } from "./reprises";

/** Ce que l'état signifie pour l'étudiant ; la Scolarité lit le même fait à la troisième personne. */
const SITUATION: Record<AbandonDetail["statut"], [etudiant: string, scolarite: string]> = {
  CONSTATE: [
    "La Scolarité a constaté votre abandon : votre inscription de l'année n'est plus active.",
    "L'inscription de l'année n'est plus active.",
  ],
  REPRISE_DEMANDEE: [
    "Votre demande de reprise est à l'étude. Votre inscription reste inactive jusqu'à la réponse finale.",
    "La demande de reprise est à l'étude. L'inscription reste inactive jusqu'à la fin du circuit.",
  ],
  REPRISE_ACCORDEE: [
    "Votre reprise est accordée : votre inscription est de nouveau active.",
    "La reprise est accordée : l'inscription est de nouveau active.",
  ],
  REPRISE_REFUSEE: [
    "Votre demande de reprise est refusée. Vous pouvez en déposer une nouvelle, qui vaut recours.",
    "La demande de reprise est refusée. Une nouvelle demande reste possible et vaut recours.",
  ],
};

/**
 * Abandon et demande de reprise — GET /abandons/:id, commun à la Scolarité et
 * à l'étudiant. Le détail de la demande n'est lisible que par qui y prend part :
 * sans lui, la fiche donne l'étape en cours.
 */
export function FicheAbandon({ id, base, etudiant = false }: { id: string; base: string; etudiant?: boolean }) {
  const { user, accessToken } = useAuthStore();
  const chemin = `/abandons/${encodeURIComponent(id)}`;
  const abandon = useResource<AbandonDetail>(chemin, accessToken);
  const a = abandon.data;
  const instanceId = a?.circuit?.instanceId;
  const circuit = useResource<Reprise>(`/circuits/instances/${instanceId}`, accessToken, !!instanceId);
  const { submitting, error: refus, run, reset } = useSubmit();
  const [confirme, setConfirme] = useState(false);
  const [succes, setSucces] = useState("");

  if (!a || !user) {
    return (
      <div>
        <BackLink href={base} label="Retour à la liste" />
        {abandon.status === "error" ? (
          <ErrorState message={abandon.error} onRetry={abandon.reload} />
        ) : (
          <LoadingState label="Chargement de l'abandon…" />
        )}
      </div>
    );
  }

  // Après une nouvelle demande, l'instance précédente reste un instant en mémoire.
  const reprise = circuit.data?.id === instanceId && circuit.status !== "error" ? circuit.data : null;

  function relire(message = "") {
    reset();
    setConfirme(false);
    setSucces(message);
    void abandon.reload();
    if (instanceId) void circuit.reload();
  }

  async function demander() {
    if (await run(`${chemin}/demander-reprise`, "POST")) relire("Demande de reprise déposée.");
  }

  return (
    <div>
      <BackLink href={base} label="Retour à la liste" />
      <div className="mt-3">
        <PageHeader
          title={etudiant ? `Abandon, année ${a.annee.libelle}` : `${a.etudiant.prenom} ${a.etudiant.nom}`}
          description={SITUATION[a.statut][etudiant ? 0 : 1]}
          action={<StatusBadge {...ABANDON_BADGES[a.statut]} />}
        />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {abandon.status === "error" && <ErrorState message={abandon.error} onRetry={abandon.reload} />}
      {/* 404 : le compte ne prend pas part à la demande. L'étape en cours suffit alors. */}
      {circuit.status === "error" && circuit.errorStatus !== 404 && (
        <ErrorState message={circuit.error} onRetry={circuit.reload} />
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Inscription">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {!etudiant && <DetailItem label="Matricule">{a.etudiant.matricule ?? "Sans matricule"}</DetailItem>}
          {!etudiant && <DetailItem label="Année universitaire">{a.annee.libelle}</DetailItem>}
          <DetailItem label="Classe">{a.classe ? `${a.classe.libelle} (${a.classe.niveau})` : "—"}</DetailItem>
          <DetailItem label="Abandon constaté le">{formatDate(a.dateConstat)}</DetailItem>
        </dl>
      </section>

      {a.repriseDemandable && (
        <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-reprise">
          <h2 id="titre-reprise" className="text-base font-semibold text-navy">
            Reprendre les études
          </h2>
          <p className="mt-1 text-sm text-navy/60">
            La demande passe par le Secrétariat central, la section et le département avant la décision.
          </p>
          {confirme ? (
            <ConfirmPanel
              id="reprise"
              tone="primary"
              title={
                etudiant
                  ? `Demander la reprise de vos cours pour ${a.annee.libelle} ?`
                  : `Déposer la demande de reprise de ${a.etudiant.prenom} ${a.etudiant.nom} ?`
              }
              confirmLabel="Confirmer la demande"
              pendingLabel="Envoi…"
              pending={submitting}
              onConfirm={() => void demander()}
              onCancel={() => {
                reset();
                setConfirme(false);
              }}
            >
              {etudiant
                ? "Vous pourrez la retirer tant que la décision n'est pas prise."
                : "Vous pourrez la retirer tant que la décision n'est pas prise. L'étudiant sera prévenu de la réponse."}
            </ConfirmPanel>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSucces("");
                setConfirme(true);
              }}
              className={`${PRIMARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
            >
              Demander la reprise
            </button>
          )}
          <ErreurAction
            message={refus}
            onRefresh={() => relire()}
            refreshing={abandon.status === "loading"}
            label="Actualiser la fiche"
          />
        </section>
      )}

      {reprise ? (
        <RepriseActions
          reprise={reprise}
          user={user}
          onDone={relire}
          onRefresh={() => relire()}
          refreshing={abandon.status === "loading" || circuit.status === "loading"}
        />
      ) : (
        a.circuit?.etapeEnCours &&
        circuit.errorStatus === 404 && (
          <p className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 text-sm text-navy">
            Étape en cours : {a.circuit.etapeEnCours}
            {a.circuit.echeance && `, attendue avant le ${formatDate(a.circuit.echeance)}`}.
          </p>
        )
      )}

      <Etapes etapes={etapesAbandon(a, reprise, etudiant)} />
    </div>
  );
}
