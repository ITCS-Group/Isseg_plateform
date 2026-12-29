"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { signalerMessagesLus } from "@/lib/messagesLus";
import type { MessageDetailResponseDto } from "@/lib/types/messagerie";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { MessageDuFil } from "../_components/MessageDuFil";
import { MessageForm } from "../_components/MessageForm";
import { API_MESSAGES, estNonLu, interlocuteurs, nomsDe, PAGE_MESSAGES } from "../_lib/messages";

/**
 * Discussion d'un message — GET /messages/:id/fil, du plus récent au plus
 * ancien ; adresse aussi mise par l'API dans la notification. Les messages
 * affichés sont marqués lus (PATCH /messages/lecture).
 */
export default function MessagePage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { accessToken, user } = useAuthStore();
  const moi = user?.id;
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<MessageDetailResponseDto>(
    `${API_MESSAGES}/${encodeURIComponent(params.id)}/fil`,
    { token: accessToken, limit: 20, enabled: !!accessToken },
  );
  /** Destinataires de la réponse en cours de rédaction. */
  const [reponse, setReponse] = useState<{ id: string; nom: string; prenom: string }[] | null>(null);
  const signales = useRef(new Set<string>());

  useEffect(() => {
    if (!accessToken || !data) return;
    const ids = data.filter((m) => estNonLu(m, moi) && !signales.current.has(m.id)).map((m) => m.id);
    if (ids.length === 0) return;
    ids.forEach((id) => signales.current.add(id));
    apiFetch(`${API_MESSAGES}/lecture`, { method: "PATCH", token: accessToken, body: { messageIds: ids } })
      .then(signalerMessagesLus)
      // Sans gravité : les messages restent « non lus » et repartiront à la prochaine ouverture.
      .catch(() => ids.forEach((id) => signales.current.delete(id)));
  }, [accessToken, data, moi]);

  if (!data || !meta) {
    return (
      <div>
        <BackLink href={PAGE_MESSAGES} label="Retour aux messages" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : (
          <LoadingState label="Chargement de la discussion…" />
        )}
      </div>
    );
  }

  const dernier = data[0];
  const { auteur, tous } = interlocuteurs(dernier, moi);
  // La réponse suit le dernier message de la discussion : il est sur la première page.
  const peutRepondre = meta.page === 1 && status === "ready" && tous.length > 0;

  return (
    <div>
      <BackLink href={PAGE_MESSAGES} label="Retour aux messages" />
      <div className="mt-3">
        <PageHeader
          title={tous.length > 0 ? `Discussion avec ${nomsDe(tous)}` : "Message à vous-même"}
          description={meta.total > 1 ? `${meta.total} messages, du plus récent au plus ancien` : undefined}
        />
      </div>

      {peutRepondre && !reponse && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={() => setReponse(auteur)} className={PRIMARY_BUTTON_CLASS}>
            Répondre
          </button>
          {tous.length > auteur.length && (
            <button type="button" onClick={() => setReponse(tous)} className={SECONDARY_BUTTON_CLASS}>
              Répondre à tous ({tous.length})
            </button>
          )}
        </div>
      )}
      {peutRepondre && reponse && (
        <MessageForm
          destinataireIds={reponse.map((d) => d.id)}
          reponseAId={dernier.id}
          label={`Réponse à ${nomsDe(reponse)}`}
          submitLabel="Envoyer la réponse"
          onSent={(r) => router.push(`${PAGE_MESSAGES}/${r.id}`)}
          onCancel={() => setReponse(null)}
        />
      )}

      {status === "loading" && <LoadingState label="Chargement de la discussion…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && (
        <ol className="mt-4 max-w-3xl space-y-3" aria-label="Messages de la discussion">
          {data.map((m) => (
            <MessageDuFil key={m.id} message={m} moi={moi} nouveau={estNonLu(m, moi)} />
          ))}
        </ol>
      )}
      {meta.totalPages > 1 && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="message(s)" />}
    </div>
  );
}
