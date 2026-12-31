"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { PresenceParticipant, SessionCertifianteDetail } from "@/lib/types/certifications";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_CERTIFICATIONS, gereCertifications, jourLong, pageSession } from "../../../../_lib/certifications";

const CHOIX = [
  { present: true, label: "Présent", actif: "border-status-green bg-status-green/10 text-status-green" },
  { present: false, label: "Absent", actif: "border-status-red bg-status-red/10 text-status-red" },
] as const;

/** Feuille de présence d'une journée — GET et PUT /certifications/journees/:id/presences. */
export default function FeuillePresencePage({ params }: { params: { id: string; journeeId: string } }) {
  const router = useRouter();
  const { accessToken, user } = useAuthStore();
  const gestion = gereCertifications(user?.roles);
  const api = `${API_CERTIFICATIONS}/journees/${encodeURIComponent(params.journeeId)}`;
  const session = useResource<SessionCertifianteDetail>(
    `${API_CERTIFICATIONS}/sessions/${encodeURIComponent(params.id)}`,
    accessToken,
  );
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<PresenceParticipant>(`${api}/presences`, {
    token: accessToken,
    limit: 50,
    enabled: !!accessToken,
  });
  const { submitting, error: refus, run, reset } = useSubmit();
  /** Seulement ce qui diffère de l'API : le reste n'est pas renvoyé. */
  const [saisies, setSaisies] = useState<Record<string, boolean>>({});
  const [succes, setSucces] = useState("");
  const [retrait, setRetrait] = useState(false);

  const journee = session.data?.journees.find((j) => j.id === params.journeeId);
  const nombre = Object.keys(saisies).length;
  const modifiables = data?.filter((p) => !p.fige) ?? [];
  const aRelever = modifiables.filter((p) => p.present === null && !(p.participantId in saisies));

  function marquer(p: PresenceParticipant, present: boolean) {
    setSucces("");
    setSaisies(({ [p.participantId]: _avant, ...reste }) =>
      p.present === present ? reste : { ...reste, [p.participantId]: present },
    );
  }

  function marquerLesAutres() {
    setSucces("");
    setSaisies((s) => ({ ...s, ...Object.fromEntries(aRelever.map((p) => [p.participantId, true])) }));
  }

  async function enregistrer() {
    if (submitting || nombre === 0) return;
    const presences = Object.entries(saisies).map(([participantId, present]) => ({ participantId, present }));
    if ((await run(`${api}/presences`, "PUT", { presences })) === null) return;
    setSaisies({});
    setSucces(`${nombre} présence(s) enregistrée(s).`);
    refetch();
    session.reload();
  }

  async function retirer() {
    if ((await run(api, "DELETE")) !== null) router.push(pageSession(params.id));
  }

  return (
    <div>
      <BackLink href={pageSession(params.id)} label="Retour à la session" />
      <div className="mt-3">
        <PageHeader
          title={journee ? `Présences du ${jourLong(journee.date)}` : "Présences"}
          description={session.data?.intitule}
          action={
            gestion &&
            journee?.relevees === 0 &&
            !retrait && (
              <button
                type="button"
                onClick={() => {
                  reset();
                  setRetrait(true);
                }}
                className={DANGER_BUTTON_CLASS}
              >
                Retirer cette journée
              </button>
            )
          }
        />
      </div>
      {retrait && (
        <ConfirmPanel
          id="retrait-journee"
          title="Retirer cette journée de la session ?"
          confirmLabel="Retirer la journée"
          pendingLabel="Retrait…"
          pending={submitting}
          tone="danger"
          onConfirm={() => void retirer()}
          onCancel={() => setRetrait(false)}
        >
          Elle ne comptera plus dans l&rsquo;assiduité.
        </ConfirmPanel>
      )}

      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {refus && <ErrorState message={refus} />}
      {status === "loading" && <LoadingState label="Chargement de la feuille de présence…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message="Aucun participant inscrit : inscrivez-les d'abord depuis la session." />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          {gestion && aRelever.length > 1 && (
            <button
              type="button"
              onClick={marquerLesAutres}
              disabled={submitting}
              className={`${SECONDARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
            >
              Marquer présents les {aRelever.length} non relevés
            </button>
          )}
          <ul className="mt-4 divide-y divide-navy/5 rounded-2xl border border-navy/10 bg-white">
            {data.map((p) => {
              const present = saisies[p.participantId] ?? p.present;
              return (
                <li
                  key={p.participantId}
                  className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4"
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-navy">
                      {p.nom} {p.prenom}
                    </p>
                    {p.fige && <p className="text-xs text-navy/60">Résultat prononcé : la présence ne change plus.</p>}
                  </div>
                  {gestion && !p.fige ? (
                    <div
                      role="group"
                      aria-label={`Présence de ${p.prenom} ${p.nom}`}
                      className="grid flex-shrink-0 grid-cols-2 gap-2"
                    >
                      {CHOIX.map((c) => (
                        <button
                          key={c.label}
                          type="button"
                          aria-pressed={present === c.present}
                          onClick={() => marquer(p, c.present)}
                          disabled={submitting}
                          className={`min-h-[2.75rem] rounded-lg border px-4 py-2 text-sm font-medium sm:min-h-[2.25rem] sm:py-1 ${
                            present === c.present ? c.actif : "border-navy/20 bg-white text-navy hover:bg-page"
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="flex-shrink-0 text-sm text-navy/70">
                      {present === null ? "Pas encore relevée" : present ? "Présent" : "Absent"}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {nombre > 0 ? (
            <div className="sticky bottom-0 mt-4 flex flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-navy/70">{nombre} présence(s) à enregistrer avant de quitter cette page.</p>
              <button
                type="button"
                onClick={() => void enregistrer()}
                disabled={submitting}
                className={PRIMARY_BUTTON_CLASS}
              >
                {submitting ? "Enregistrement…" : "Enregistrer les présences"}
              </button>
            </div>
          ) : (
            meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="participant(s)" />
          )}
        </>
      )}
    </div>
  );
}
