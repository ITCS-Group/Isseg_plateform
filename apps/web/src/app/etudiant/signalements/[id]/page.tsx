"use client";

import { useAuthStore } from "@/lib/auth";
import type { SignalementDetail } from "@/lib/types/signalements";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { Etapes } from "../../_components/Etapes";
import { SIGNALEMENT_BADGES, titreSignalement } from "../../_lib/signalements";

function etapes(s: SignalementDetail): { label: string; le: string }[] {
  return [
    { label: s.parEtudiant ? "Signalement déposé" : "Signalement ouvert par la Scolarité", le: s.createdAt },
    ...(s.transmisLe ? [{ label: `Transmis : ${s.transmisA ?? "service concerné"}`, le: s.transmisLe }] : []),
    ...(s.closLe ? [{ label: "Clos par la Scolarité", le: s.closLe }] : []),
  ];
}

/** Un signalement et son suivi — GET /signalements-scolarite/:id (lien des notifications). */
export default function SignalementPage({ params }: { params: { id: string } }) {
  const { accessToken } = useAuthStore();
  const { data: s, status, error, reload } = useResource<SignalementDetail>(
    `/signalements-scolarite/${params.id}`,
    accessToken,
  );

  return (
    <div>
      <BackLink href="/etudiant/signalements" label="Retour aux signalements" />
      {status === "loading" && <LoadingState label="Chargement du signalement…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && s && (
        <div className="mt-3">
          <PageHeader title={titreSignalement(s)} action={<StatusBadge {...SIGNALEMENT_BADGES[s.statut]} />} />
          {s.motifCloture && (
            <div className="mt-4 rounded-2xl border border-navy/20 bg-white p-4 text-sm text-navy">
              <p className="font-medium">Réponse de la Scolarité</p>
              <p className="mt-1 whitespace-pre-line break-words">{s.motifCloture}</p>
            </div>
          )}
          <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
            <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {s.valeurConstatee && <DetailItem label="Ce qui est écrit">{s.valeurConstatee}</DetailItem>}
              {s.valeurAttendue && <DetailItem label="Ce qui devrait être écrit">{s.valeurAttendue}</DetailItem>}
              <div className="min-w-0 md:col-span-2">
                <DetailItem label="Explications">
                  <span className="whitespace-pre-line">{s.description}</span>
                </DetailItem>
              </div>
            </dl>
          </section>
          <Etapes etapes={etapes(s)} />
        </div>
      )}
    </div>
  );
}
