"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { SignalementScolariteDetail } from "@/lib/types/signalements";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "@/app/etudiant/_components/Etapes";
import { titreSignalement } from "@/app/etudiant/_lib/signalements";
import { SignalementActions } from "../../_components/SignalementActions";
import { peutInstruireSignalements, SIGNALEMENT_SCOLARITE_BADGES } from "../../_lib/signalements";

function etapes(s: SignalementScolariteDetail): { label: string; le: string }[] {
  return [
    { label: s.parEtudiant ? "Déposé par l'étudiant" : "Ouvert par la Scolarité", le: s.createdAt },
    ...(s.transmisLe ? [{ label: `Transmis : ${s.transmisA ?? "service concerné"}`, le: s.transmisLe }] : []),
    ...(s.closLe ? [{ label: "Clos", le: s.closLe }] : []),
  ];
}

/**
 * Traitement d'un signalement — GET /signalements-scolarite/:id (lien des
 * notifications). Le signalement reste affiché pendant une actualisation.
 */
export default function SignalementScolaritePage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const { data: s, status, error, reload, setData } = useResource<SignalementScolariteDetail>(
    `/signalements-scolarite/${params.id}`,
    accessToken,
  );
  const [succes, setSucces] = useState("");

  if (!s) {
    return (
      <div>
        <BackLink href="/scolarite/signalements" label="Retour aux signalements" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du signalement…" />
        )}
      </div>
    );
  }

  return (
    <div>
      <BackLink href="/scolarite/signalements" label="Retour aux signalements" />
      <div className="mt-3">
        <PageHeader
          title={titreSignalement(s)}
          description={`${s.etudiant.prenom} ${s.etudiant.nom}, ${s.etudiant.matricule ?? "sans matricule"}`}
          action={<StatusBadge {...SIGNALEMENT_SCOLARITE_BADGES[s.statut]} />}
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-contenu">
        <h2 id="titre-contenu" className="text-base font-semibold text-navy">
          Signalement
        </h2>
        <dl className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
          {s.valeurConstatee && <DetailItem label="Ce qui est écrit">{s.valeurConstatee}</DetailItem>}
          {s.valeurAttendue && <DetailItem label="Ce qui devrait être écrit">{s.valeurAttendue}</DetailItem>}
          <div className="min-w-0 md:col-span-2">
            <DetailItem label="Explications">
              <span className="whitespace-pre-line">{s.description}</span>
            </DetailItem>
          </div>
          {s.commentaireTransmission && (
            <div className="min-w-0 md:col-span-2">
              <DetailItem label="Observations à la transmission">
                <span className="whitespace-pre-line">{s.commentaireTransmission}</span>
              </DetailItem>
            </div>
          )}
          {s.motifCloture && (
            <div className="min-w-0 md:col-span-2">
              <DetailItem label="Réponse à l'étudiant">
                <span className="whitespace-pre-line">{s.motifCloture}</span>
              </DetailItem>
            </div>
          )}
        </dl>
      </section>

      {peutInstruireSignalements(user?.roles ?? []) && (
        <SignalementActions
          signalement={s}
          refreshing={status === "loading"}
          onRefresh={() => {
            setSucces("");
            reload();
          }}
          onDone={(message, signalement) => {
            setSucces(message);
            setData(signalement);
          }}
        />
      )}

      <Etapes etapes={etapes(s)} />
    </div>
  );
}
