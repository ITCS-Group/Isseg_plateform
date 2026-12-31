"use client";

import { useState } from "react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { BADGE_NEUTRE } from "@/components/diplomes/signataire";
import { useAuthStore } from "@/lib/auth";
import type { Consommable, Mouvement, MouvementEtStock } from "@/lib/types/laboratoires";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { API_LABORATOIRES, formatQuantite, TEXTE_MAX } from "../_lib/laboratoires";
import { parametresPeriode, PERIODE_VIDE, PeriodeFiltre } from "./PeriodeFiltre";

const origine = (m: Mouvement) =>
  m.seance ? `Séance : ${m.seance.intitule}` : (m.motif ?? (m.type === "ENTREE" ? "Entrée en stock" : "Sortie"));

/** Entrées et sorties d'un consommable, avec leur annulation — GET /laboratoires/consommables/:id/mouvements. */
export function Mouvements({
  consommable: c,
  peutSaisir,
  onAnnule,
}: {
  consommable: Consommable;
  peutSaisir: boolean;
  onAnnule: (consommable: Consommable) => void;
}) {
  const { accessToken } = useAuthStore();
  const { submitting, error: refus, run, reset } = useSubmit();
  const [periode, setPeriode] = useState(PERIODE_VIDE);
  const [aAnnuler, setAAnnuler] = useState<string | null>(null);
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Mouvement>(
    `${API_LABORATOIRES}/consommables/${c.id}/mouvements`,
    { token: accessToken, limit: 20, params: parametresPeriode(periode), enabled: !!accessToken },
  );

  async function annuler(id: string, motif: string) {
    const fait = await run<MouvementEtStock>(`${API_LABORATOIRES}/mouvements/${id}/annulation`, "POST", { motif });
    if (!fait) return;
    setAAnnuler(null);
    onAnnule(fait.consommable);
  }

  return (
    <section className="mt-6" aria-labelledby="titre-mouvements">
      <h3 id="titre-mouvements" className="text-base font-semibold text-navy">
        Entrées et sorties
      </h3>
      <PeriodeFiltre
        value={periode}
        onChange={(p) => {
          setPeriode(p);
          setPage(1);
        }}
        labelAnnules="Montrer aussi les mouvements annulés"
      />
      {status === "loading" && <LoadingState label="Chargement des mouvements…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState
          message={
            periode.du || periode.au ? "Aucun mouvement sur cette période." : "Aucun mouvement. Le stock est donc nul."
          }
        />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-navy/5 rounded-2xl border border-navy/10 bg-white">
            {data.map((m) => (
              <li key={m.id} className="p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-navy">
                      <span className={m.annuleLe ? "line-through" : ""}>
                        {m.type === "ENTREE" ? "+ " : "− "}
                        {formatQuantite(m.quantite, c.unite)}
                      </span>
                      {m.annuleLe && <StatusBadge label="Annulé" className={BADGE_NEUTRE} />}
                    </p>
                    <p className="break-words text-xs text-navy/60">
                      {formatDate(m.date)} · {origine(m)}
                    </p>
                    {m.motifAnnulation && (
                      <p className="break-words text-xs text-navy/60">Annulé : {m.motifAnnulation}</p>
                    )}
                  </div>
                  {peutSaisir && !m.annuleLe && !m.seance && aAnnuler !== m.id && (
                    <button
                      type="button"
                      onClick={() => {
                        reset();
                        setAAnnuler(m.id);
                      }}
                      aria-label={`Annuler le mouvement du ${formatDate(m.date)}, ${formatQuantite(m.quantite, c.unite)}`}
                      className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
                    >
                      Annuler
                    </button>
                  )}
                </div>
                {aAnnuler === m.id && (
                  <MotifForm
                    id="motif-mouvement"
                    label="Pourquoi annuler ce mouvement ?"
                    hint="Il restera dans l'historique et le stock sera corrigé."
                    max={TEXTE_MAX}
                    submitLabel="Annuler le mouvement"
                    cancelLabel="Garder"
                    pending={submitting}
                    error={refus}
                    onSubmit={(motif) => void annuler(m.id, motif)}
                    onCancel={() => setAAnnuler(null)}
                  />
                )}
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="mouvement(s)" />}
        </>
      )}
    </section>
  );
}
