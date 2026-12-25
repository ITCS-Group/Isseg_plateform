"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { MemoireDetail, SujetMemoire } from "@/lib/types/memoires";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import {
  DANGER_BUTTON_CLASS,
  DetailItem,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage, useResource } from "@/app/bibliotheque/_lib/useResource";
import { ManuscritSection } from "../../_components/ManuscritSection";
import { MotifForm } from "../../_components/MotifForm";
import { SujetForm } from "../../_components/SujetForm";
import {
  ACTION_MEMOIRE_LABELS,
  badgeMemoire,
  decisionMotivee,
  MOTIF_RETRAIT_MAX,
  prochaineEtape,
  QUALITE_JURY_LABELS,
} from "../../_lib/memoire";

/** Correction ou retrait d'une proposition, avant la validation du sujet. */
function ActionsProposition({ memoire, onDone }: { memoire: MemoireDetail; onDone: (message: string) => void }) {
  const { accessToken } = useAuthStore();
  const [ouvert, setOuvert] = useState<"" | "correction" | "retrait">("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  function basculer(formulaire: typeof ouvert) {
    setOuvert(formulaire);
    setError("");
  }

  async function envoyer(chemin: string, method: "PUT" | "POST", corps: object, message: string) {
    if (!accessToken) return;
    setPending(true);
    setError("");
    try {
      await apiFetch<MemoireDetail>(`/memoires/${memoire.id}${chemin}`, {
        method,
        token: accessToken,
        body: { version: memoire.version, ...corps },
      });
      setOuvert("");
      onDone(message);
    } catch (e) {
      setError(mutationErrorMessage(e));
    } finally {
      setPending(false);
    }
  }

  if (ouvert === "correction") {
    return (
      <SujetForm
        initial={memoire}
        submitLabel="Enregistrer la correction"
        pending={pending}
        error={error}
        onSubmit={(sujet: SujetMemoire) => envoyer("", "PUT", sujet, "Votre proposition est corrigée.")}
        onCancel={() => basculer("")}
      />
    );
  }
  if (ouvert === "retrait") {
    return (
      <MotifForm
        id="motif-retrait"
        label="Motif du retrait"
        hint="Le retrait est définitif. Le sujet redevient disponible et vous pourrez en proposer un autre."
        max={MOTIF_RETRAIT_MAX}
        submitLabel="Retirer ma proposition"
        pending={pending}
        error={error}
        onSubmit={(motif) => envoyer("/abandon", "POST", { motif }, "Votre proposition est retirée.")}
        onCancel={() => basculer("")}
      />
    );
  }
  return (
    <div className="mt-4 flex flex-col gap-2 sm:flex-row">
      <button type="button" onClick={() => basculer("correction")} className={SECONDARY_BUTTON_CLASS}>
        Corriger ma proposition
      </button>
      <button type="button" onClick={() => basculer("retrait")} className={DANGER_BUTTON_CLASS}>
        Retirer ma proposition
      </button>
    </div>
  );
}

function Soutenance({ memoire: m }: { memoire: MemoireDetail }) {
  return (
    <section
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-soutenance"
    >
      <h2 id="titre-soutenance" className="text-base font-semibold text-navy">
        Soutenance
      </h2>
      <dl className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
        <DetailItem label="Date et heure">{formatDateTime(m.dateSoutenance)}</DetailItem>
        <DetailItem label="Lieu">{m.lieuSoutenance ?? "—"}</DetailItem>
        <div className="min-w-0 md:col-span-2">
          <DetailItem label="Jury">
            <ul className="space-y-1">
              {m.jury.map((j, i) => (
                <li key={`${j.nom}-${i}`}>
                  {j.nom} <span className="text-navy/60">({QUALITE_JURY_LABELS[j.qualite]})</span>
                </li>
              ))}
            </ul>
          </DetailItem>
        </div>
      </dl>
    </section>
  );
}

function Historique({ memoire }: { memoire: MemoireDetail }) {
  return (
    <section
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      aria-labelledby="titre-historique"
    >
      <h2 id="titre-historique" className="text-base font-semibold text-navy">
        Historique
      </h2>
      <ol className="mt-3 space-y-3">
        {memoire.historique.map((e, i) => (
          <li key={`${e.date}-${i}`} className="border-l-2 border-navy/10 pl-3">
            <p className="text-sm font-medium text-navy">{ACTION_MEMOIRE_LABELS[e.action]}</p>
            <p className="text-xs text-navy/60">{formatDateTime(e.date)}</p>
            {e.motif && <p className="mt-1 whitespace-pre-line break-words text-sm text-navy/70">{e.motif}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Un mémoire de l'étudiant — GET /memoires/:id (lien des notifications, via /memoires/:id). */
export default function MemoirePage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const { data: m, status, error, reload } = useResource<MemoireDetail>(`/memoires/${params.id}`, accessToken);
  const [message, setMessage] = useState("");
  const decision = m && decisionMotivee(m);

  function terminer(texte: string) {
    setMessage(texte);
    reload();
  }

  return (
    <div>
      <BackLink href="/etudiant/memoire" label="Retour au mémoire" />
      {status === "loading" && !m && <LoadingState label="Chargement du mémoire…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {/* Reste affiché pendant une relecture : un formulaire ouvert n'est pas perdu. */}
      {m && (
        <div className="mt-3" aria-busy={status === "loading"}>
          <PageHeader
            title={m.sujet}
            description={`${m.filiere} · ${m.annee}`}
            action={<StatusBadge {...badgeMemoire(m)} />}
          />
          {message && <SuccessMessage>{message}</SuccessMessage>}
          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 text-sm text-navy">{prochaineEtape(m)}</p>
            <button
              type="button"
              onClick={() => {
                setMessage("");
                reload();
              }}
              disabled={status === "loading"}
              className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
            >
              {status === "loading" ? "Actualisation…" : "Actualiser"}
            </button>
          </div>
          {decision && (
            <div
              className={`mt-4 rounded-2xl border p-4 text-sm text-navy ${
                m.statut === "VALIDE"
                  ? "border-status-orange/30 bg-status-orange/5"
                  : "border-status-red/30 bg-status-red/5"
              }`}
            >
              <p className="font-medium">{ACTION_MEMOIRE_LABELS[decision.action]}</p>
              <p className="mt-1 whitespace-pre-line break-words">{decision.motif}</p>
            </div>
          )}
          {m.statut === "PROPOSE" && <ActionsProposition memoire={m} onDone={terminer} />}
          {(m.statut === "PROGRAMME" || m.statut === "SOUTENU") && <Soutenance memoire={m} />}
          <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
            <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <DetailItem label="Encadrant">
                {m.encadrant ? `${m.encadrant.prenom} ${m.encadrant.nom}` : "Pas encore désigné"}
              </DetailItem>
              {m.coEncadrant && <DetailItem label="Co-encadrant">{m.coEncadrant}</DetailItem>}
              {!m.encadrant && m.encadrantSouhaite && (
                <DetailItem label="Encadrant souhaité">{m.encadrantSouhaite}</DetailItem>
              )}
              <div className="min-w-0 md:col-span-2">
                <DetailItem label="Problématique">
                  <span className="whitespace-pre-line">{m.problematique ?? "Non renseignée"}</span>
                </DetailItem>
              </div>
            </dl>
          </section>
          {(m.pieces.length > 0 || m.statut === "VALIDE") && (
            <ManuscritSection memoire={m} onDone={() => terminer("Votre manuscrit est déposé.")} />
          )}
          <Historique memoire={m} />
        </div>
      )}
    </div>
  );
}
