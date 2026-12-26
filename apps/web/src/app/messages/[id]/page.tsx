"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { MessageResponseDto } from "@/lib/types/messagerie";
import { MessageForm } from "../_components/MessageForm";
import { API_MESSAGES, PAGE_ENVOYES, PAGE_MESSAGES } from "../_lib/messages";

/** Lecture d'un message — GET /messages/:id ; adresse aussi mise par l'API dans la notification. */
export default function MessagePage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { accessToken, user } = useAuthStore();
  const {
    data: m,
    status,
    error,
    reload,
  } = useResource<MessageResponseDto>(`${API_MESSAGES}/${encodeURIComponent(params.id)}`, accessToken);
  const [reponse, setReponse] = useState(false);

  if (!m) {
    return (
      <div>
        <BackLink href={PAGE_MESSAGES} label="Retour aux messages" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du message…" />
        )}
      </div>
    );
  }

  const envoye = m.expediteurId === user?.id;
  const expediteur = `${m.expediteurPrenom} ${m.expediteurNom}`;

  return (
    <div>
      <BackLink
        href={envoye ? PAGE_ENVOYES : PAGE_MESSAGES}
        label={envoye ? "Retour aux messages envoyés" : "Retour aux messages"}
      />
      <div className="mt-3">
        <PageHeader
          title={envoye ? "Message envoyé" : `Message de ${expediteur}`}
          description={formatDateTime(m.date)}
        />
      </div>
      <article className="mt-4 max-w-3xl rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <p className="break-words text-sm text-navy/70">
          À {m.destinataires.map((d) => (d.id === user?.id ? "vous" : `${d.prenom} ${d.nom}`)).join(", ")}
        </p>
        <p className="mt-3 whitespace-pre-line break-words text-sm text-navy">{m.contenu}</p>
        {!envoye && !reponse && (
          <button
            type="button"
            onClick={() => setReponse(true)}
            className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
          >
            Répondre
          </button>
        )}
      </article>
      {reponse && (
        <MessageForm
          destinataireIds={[m.expediteurId]}
          label={`Réponse à ${expediteur}`}
          submitLabel="Envoyer la réponse"
          onSent={(r) => router.push(`${PAGE_MESSAGES}/${r.id}`)}
          onCancel={() => setReponse(false)}
        />
      )}
    </div>
  );
}
