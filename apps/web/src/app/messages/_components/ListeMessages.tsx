"use client";

import Link from "next/link";
import { Paperclip, PenSquare } from "lucide-react";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { LinkButton } from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { MessageResponseDto } from "@/lib/types/messagerie";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_MESSAGES, estNonLu, etatLecture, nomsDe, PAGE_ECRIRE, PAGE_MESSAGES } from "../_lib/messages";

/** Messages reçus ou envoyés — GET /messages/recus, GET /messages/envoyes (paginés). */
export function ListeMessages({ boite }: { boite: "recus" | "envoyes" }) {
  const { accessToken, user } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<MessageResponseDto>(
    `${API_MESSAGES}/${boite}`,
    { token: accessToken, limit: 20, enabled: !!accessToken },
  );
  const recus = boite === "recus";

  return (
    <div>
      <PageHeader
        title={recus ? "Messages reçus" : "Messages envoyés"}
        action={
          <LinkButton href={PAGE_ECRIRE}>
            <PenSquare size={16} strokeWidth={1.75} aria-hidden="true" />
            Écrire
          </LinkButton>
        }
      />
      {status === "loading" && <LoadingState label="Chargement des messages…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={recus ? "Vous n'avez reçu aucun message." : "Vous n'avez envoyé aucun message."} />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-6 space-y-3">
            {data.map((m) => {
              const nonLu = recus && estNonLu(m, user?.id);
              return (
                <li key={m.id}>
                  <Link
                    href={`${PAGE_MESSAGES}/${m.id}`}
                    className={`block rounded-2xl border bg-white p-4 transition-colors hover:border-navy/30 ${
                      nonLu ? "border-gold" : "border-navy/10"
                    }`}
                  >
                    <span className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                      <span className={`min-w-0 break-words text-sm text-navy ${nonLu ? "font-bold" : "font-medium"}`}>
                        {recus ? `${m.expediteurPrenom} ${m.expediteurNom}` : `À ${nomsDe(m.destinataires)}`}
                        {nonLu && (
                          <span className="ml-2 inline-block rounded-full bg-gold px-2 py-0.5 text-xs font-semibold">
                            Non lu
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-xs text-navy/60">{formatDateTime(m.date)}</span>
                    </span>
                    <span className="mt-1 line-clamp-2 break-words text-sm text-navy/70">{m.contenu}</span>
                    {(m.nombrePieces > 0 || !recus) && (
                      <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-navy/60">
                        {m.nombrePieces > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Paperclip size={14} strokeWidth={1.75} aria-hidden="true" />
                            {m.nombrePieces} pièce{m.nombrePieces > 1 ? "s" : ""} jointe{m.nombrePieces > 1 ? "s" : ""}
                          </span>
                        )}
                        {!recus && <span>{etatLecture(m)}</span>}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="message(s)" />}
        </>
      )}
    </div>
  );
}
