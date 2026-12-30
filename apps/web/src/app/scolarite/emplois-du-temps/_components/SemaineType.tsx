"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import {
  API_EMPLOIS_DU_TEMPS,
  heures,
  JOURS,
  nomSalle,
  type Creneau,
  type Semestre,
} from "@/components/emploi-du-temps/emploi-du-temps";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { CreneauForm } from "./CreneauForm";

/** Semaine type d'une classe pour un semestre — GET /emplois-du-temps/creneaux. */
export function SemaineType({
  semestre,
  classeId,
  peutSaisir,
}: {
  semestre: Semestre;
  classeId: string;
  peutSaisir: boolean;
}) {
  const { accessToken } = useAuthStore();
  const { submitting, error, run, reset } = useSubmit();
  const { data, meta, status, error: erreurListe, setPage, refetch } = usePaginatedFetch<Creneau>(
    `${API_EMPLOIS_DU_TEMPS}/creneaux`,
    { token: accessToken, limit: 100, params: { semestreId: semestre.id, classeId }, enabled: !!accessToken },
  );
  /** « nouveau », ou l'identifiant du créneau modifié. */
  const [edition, setEdition] = useState("");
  const [aRetirer, setARetirer] = useState("");
  const [message, setMessage] = useState("");

  function ouvrir(cible: string) {
    setMessage("");
    setARetirer("");
    setEdition(cible);
  }

  async function retirer(c: Creneau) {
    if ((await run(`${API_EMPLOIS_DU_TEMPS}/creneaux/${c.id}`, "DELETE")) === null) return;
    setARetirer("");
    setMessage(`« ${c.cours.titre} » retiré de la semaine type.`);
    refetch();
  }

  function enregistre(c: Creneau) {
    setEdition("");
    setMessage(`« ${c.cours.titre} » placé le ${JOURS[c.jour - 1].toLowerCase()}, ${heures(c)}.`);
    refetch();
  }

  const jours = JOURS.map((nom, i) => ({ nom, creneaux: (data ?? []).filter((c) => c.jour === i + 1) })).filter(
    (j) => j.creneaux.length > 0,
  );

  return (
    <section aria-label="Semaine type">
      {peutSaisir && edition !== "nouveau" && (
        <button type="button" onClick={() => ouvrir("nouveau")} className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}>
          <Plus size={16} strokeWidth={2} aria-hidden="true" />
          Placer un cours
        </button>
      )}
      <div aria-live="polite">{message && <SuccessMessage>{message}</SuccessMessage>}</div>
      {edition === "nouveau" && (
        <CreneauForm
          semestreId={semestre.id}
          classeId={classeId}
          onDone={enregistre}
          onCancel={() => setEdition("")}
        />
      )}

      {status === "loading" && <LoadingState label="Chargement de la semaine type…" />}
      {status === "error" && <ErrorState message={erreurListe} onRetry={refetch} />}
      {status === "ready" && jours.length === 0 && (
        <EmptyState message="Aucun cours n'est encore placé pour cette classe ce semestre." />
      )}
      {status === "ready" && jours.length > 0 && (
        <ol className="mt-4 space-y-4">
          {jours.map(({ nom, creneaux }) => (
            <li key={nom} className="rounded-2xl border border-navy/10 bg-white p-4">
              <h2 className="text-sm font-semibold text-navy">{nom}</h2>
              <ul className="mt-2 divide-y divide-navy/10">
                {creneaux.map((c) => (
                  <li key={c.id} className="py-3 last:pb-0">
                    <div className="flex flex-col gap-2 sm:flex-row sm:gap-4">
                      <p className="flex-shrink-0 text-sm font-medium tabular-nums text-navy sm:w-28">{heures(c)}</p>
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-medium text-navy">{c.cours.titre}</p>
                        <p className="mt-0.5 break-words text-sm text-navy/70">
                          {c.cours.code} · {c.cours.enseignantPrenom} {c.cours.enseignantNom}
                        </p>
                        <p className="mt-0.5 break-words text-sm text-navy/70">{nomSalle(c.local)}</p>
                      </div>
                      {peutSaisir && edition !== c.id && aRetirer !== c.id && (
                        <div className="flex flex-shrink-0 gap-2 sm:items-start">
                          <button
                            type="button"
                            onClick={() => ouvrir(c.id)}
                            aria-label={`Modifier ${c.cours.titre}, ${nom.toLowerCase()} ${c.heureDebut}`}
                            className={`${SECONDARY_BUTTON_CLASS} flex-1 sm:flex-none`}
                          >
                            Modifier
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              reset();
                              ouvrir("");
                              setARetirer(c.id);
                            }}
                            aria-label={`Retirer ${c.cours.titre}, ${nom.toLowerCase()} ${c.heureDebut}`}
                            className={`${DANGER_BUTTON_CLASS} flex-1 sm:flex-none`}
                          >
                            Retirer
                          </button>
                        </div>
                      )}
                    </div>
                    {edition === c.id && (
                      <CreneauForm
                        semestreId={semestre.id}
                        classeId={classeId}
                        creneau={c}
                        onDone={enregistre}
                        onCancel={() => setEdition("")}
                      />
                    )}
                    {aRetirer === c.id && (
                      <>
                        <ConfirmPanel
                          id={`retirer-${c.id}`}
                          title={`Retirer « ${c.cours.titre} » du ${nom.toLowerCase()} ?`}
                          confirmLabel="Retirer pour tout le semestre"
                          pendingLabel="Retrait…"
                          pending={submitting}
                          tone="danger"
                          onConfirm={() => void retirer(c)}
                          onCancel={() => setARetirer("")}
                        >
                          Toutes les séances du semestre disparaissent, semaines passées, annulations et reports compris.
                          Personne n&rsquo;est prévenu automatiquement.
                        </ConfirmPanel>
                        {error && <ErrorState message={error} />}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {status === "ready" && meta && meta.totalPages > 1 && (
        <PaginationBar meta={meta} onPageChange={setPage} itemLabel="créneau(x)" />
      )}
    </section>
  );
}
