"use client";

import { useState } from "react";
import Link from "next/link";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import {
  DetailItem,
  LinkButton,
  SECONDARY_BUTTON_CLASS,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { SessionCertifianteDetail } from "@/lib/types/certifications";
import { CertificatsSession } from "../../_components/CertificatsSession";
import { JourneesSession } from "../../_components/JourneesSession";
import { ListeParticipants } from "../../_components/ListeParticipants";
import { API_CERTIFICATIONS, gereCertifications, PAGE_CERTIFICATIONS, pageSession } from "../../_lib/certifications";

/** Une session : journées, participants et certificats — GET /certifications/sessions/:id. */
export default function SessionPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const gestion = gereCertifications(user?.roles);
  const [succes, setSucces] = useState("");
  /** Change après une demande de certificats : la liste des participants les affiche. */
  const [lecture, setLecture] = useState(0);
  const {
    data: s,
    status,
    error,
    reload,
    setData,
  } = useResource<SessionCertifianteDetail>(
    `${API_CERTIFICATIONS}/sessions/${encodeURIComponent(params.id)}`,
    accessToken,
  );
  const retour = <BackLink href={PAGE_CERTIFICATIONS} label="Retour aux sessions" />;

  if (!s) {
    return (
      <div>
        {retour}
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement de la session…" />
        )}
      </div>
    );
  }

  return (
    <div>
      {retour}
      <div className="mt-3">
        <PageHeader
          title={s.intitule}
          description={`Du ${formatDate(s.dateDebut)} au ${formatDate(s.dateFin)}`}
          action={
            gestion && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Link href={`${pageSession(s.id)}/modifier`} className={SECONDARY_BUTTON_CLASS}>
                  Modifier la session
                </Link>
                <LinkButton href={`${pageSession(s.id)}/participant`}>Inscrire un participant</LinkButton>
              </div>
            )
          }
        />
      </div>

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <DetailItem label="Participants">{s.participants}</DetailItem>
          <DetailItem label="Réussites">{s.reussites}</DetailItem>
          <DetailItem label="Assiduité exigée">
            {s.assiduiteMinimum === null ? "Aucune" : `${s.assiduiteMinimum} % des journées`}
          </DetailItem>
        </dl>
      </section>

      {gestion && s.reussites > 0 && (
        <CertificatsSession
          session={s}
          onDone={(message) => {
            setSucces(message);
            setLecture((n) => n + 1);
            reload();
          }}
        />
      )}
      <JourneesSession
        session={s}
        gestion={gestion}
        onDone={(message, suivante) => {
          setSucces(message);
          setData(suivante);
          setLecture((n) => n + 1);
        }}
      />
      <ListeParticipants key={lecture} sessionId={s.id} />
    </div>
  );
}
