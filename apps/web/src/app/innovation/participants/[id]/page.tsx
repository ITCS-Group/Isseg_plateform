"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import {
  DetailItem,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { BoutonPdf } from "@/app/etudiant/_components/BoutonPdf";
import { useAuthStore } from "@/lib/auth";
import type { IdentiteParticipant, ParticipantCertification } from "@/lib/types/certifications";
import { ParticipantForm } from "../../_components/ParticipantForm";
import { ResultatParticipant } from "../../_components/ResultatParticipant";
import {
  API_CERTIFICATIONS,
  badgeResultat,
  gereCertifications,
  PAGE_CERTIFICATIONS,
  pageSession,
  phraseAssiduite,
  phraseCertificat,
} from "../../_lib/certifications";

/** Un participant : fiche, assiduité, résultat, certificat — GET /certifications/participants/:id. */
export default function ParticipantPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { accessToken, user } = useAuthStore();
  const gestion = gereCertifications(user?.roles);
  const api = `${API_CERTIFICATIONS}/participants/${encodeURIComponent(params.id)}`;
  const { data: p, status, error, reload, setData } = useResource<ParticipantCertification>(api, accessToken);
  const { submitting, error: refus, run, reset } = useSubmit();
  const [correction, setCorrection] = useState(false);
  const [succes, setSucces] = useState("");

  if (!p) {
    return (
      <div>
        <BackLink href={PAGE_CERTIFICATIONS} label="Retour aux sessions" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du participant…" />
        )}
      </div>
    );
  }

  /** Reçoit le participant renvoyé par l'API après chaque action. */
  function terminer(message: string, suivant: ParticipantCertification) {
    setSucces(message);
    setData(suivant);
  }

  async function corriger(identite: IdentiteParticipant) {
    if (!p) return;
    const suivant = await run<ParticipantCertification>(api, "PUT", { ...identite, version: p.version });
    if (!suivant) return;
    setCorrection(false);
    terminer("Fiche corrigée.", suivant);
  }

  function ouvrirCorrection(ouverte: boolean) {
    reset();
    setSucces("");
    setCorrection(ouverte);
  }

  const modifiable = gestion && p.reussi === null;
  const c = p.certificat;

  return (
    <div>
      <BackLink href={pageSession(p.sessionId)} label="Retour à la session" />
      <div className="mt-3">
        <PageHeader title={`${p.nom} ${p.prenom}`} action={<StatusBadge {...badgeResultat(p.reussi)} />} />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      {correction && modifiable ? (
        <ParticipantForm
          key={p.version}
          initial={p}
          submitLabel="Enregistrer"
          submitting={submitting}
          error={refus}
          onSubmit={corriger}
          onCancel={() => ouvrirCorrection(false)}
        />
      ) : (
        <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-fiche">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="titre-fiche" className="text-base font-semibold text-navy">
              Fiche
            </h2>
            {modifiable && (
              <button type="button" onClick={() => ouvrirCorrection(true)} className={SECONDARY_BUTTON_CLASS}>
                Corriger
              </button>
            )}
          </div>
          <dl className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <DetailItem label="Date de naissance">{formatDate(p.dateNaissance)}</DetailItem>
            <DetailItem label="Établissement ou service">{p.etablissement ?? "Non renseigné"}</DetailItem>
            <DetailItem label="Téléphone">{p.telephone ?? "Non renseigné"}</DetailItem>
            <DetailItem label="E-mail">{p.email ?? "Non renseigné"}</DetailItem>
          </dl>
        </section>
      )}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-suivi">
        <h2 id="titre-suivi" className="text-base font-semibold text-navy">
          Assiduité et résultat
        </h2>
        <dl className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DetailItem label="Assiduité">{phraseAssiduite(p.assiduite)}</DetailItem>
          <DetailItem label="Résultat">
            {p.reussi === null ? "Pas encore prononcé" : `${p.reussi ? "Réussite" : "Échec"}, le ${formatDate(p.decideLe)}`}
            {p.motif && <span className="block whitespace-pre-line text-navy/70">Motif : {p.motif}</span>}
          </DetailItem>
        </dl>
        {c && (
          <div className="mt-4 flex flex-col gap-3 border-t border-navy/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 break-words text-sm text-navy">
              {phraseCertificat(c)}
              {c.revoqueLe && ` le ${formatDate(c.revoqueLe)}`}.
            </p>
            {!c.revoqueLe && c.fichierId && <BoutonPdf fichierId={c.fichierId} numero={c.numero} />}
            {!c.revoqueLe && c.statut === "DEMANDE" && (
              <button
                type="button"
                onClick={reload}
                disabled={status === "loading"}
                className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}
              >
                {status === "loading" ? "Actualisation…" : "Actualiser"}
              </button>
            )}
          </div>
        )}
      </section>

      {gestion && (
        <ResultatParticipant
          api={api}
          participant={p}
          refreshing={status === "loading"}
          onRefresh={() => {
            setSucces("");
            reload();
          }}
          onDone={terminer}
          onRetire={() => router.push(pageSession(p.sessionId))}
        />
      )}
    </div>
  );
}
