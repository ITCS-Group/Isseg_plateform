"use client";

import { useState } from "react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { LinkButton, SECONDARY_BUTTON_CLASS, StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { BADGE_NEUTRE } from "@/components/diplomes/signataire";
import { useAuthStore } from "@/lib/auth";
import type { SeanceTp } from "@/lib/types/laboratoires";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { useLaboratoire } from "../../_components/LaboratoireCourant";
import { parametresPeriode, PERIODE_VIDE, PeriodeFiltre } from "../../_components/PeriodeFiltre";
import { API_LABORATOIRES, formatQuantite, pageLaboratoire, TEXTE_MAX } from "../../_lib/laboratoires";

/** Séances de travaux pratiques tenues — GET /laboratoires/:id/seances. */
export default function SeancesPage() {
  const { accessToken } = useAuthStore();
  const { laboratoire: l, recharger } = useLaboratoire();
  const { submitting, error: refus, run, reset } = useSubmit();
  const [periode, setPeriode] = useState(PERIODE_VIDE);
  const [aAnnuler, setAAnnuler] = useState<string | null>(null);
  const [succes, setSucces] = useState("");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<SeanceTp>(
    `${API_LABORATOIRES}/${l.id}/seances`,
    { token: accessToken, limit: 20, params: parametresPeriode(periode), enabled: !!accessToken },
  );
  const filtre = Object.keys(parametresPeriode(periode)).length > 0;

  async function annuler(id: string, motif: string) {
    if (!(await run(`${API_LABORATOIRES}/seances/${id}/annulation`, "POST", { motif }))) return;
    setAAnnuler(null);
    setSucces("Séance annulée. Ce qu'elle avait consommé est revenu en stock.");
    refetch();
    recharger();
  }

  return (
    <section className="mt-6" aria-labelledby="titre-seances">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titre-seances" className="text-base font-semibold text-navy">
          Séances de travaux pratiques
        </h2>
        {l.peutSaisir && <LinkButton href={`${pageLaboratoire(l.id)}/seance`}>Enregistrer une séance</LinkButton>}
      </div>
      <PeriodeFiltre
        value={periode}
        onChange={(p) => {
          setPeriode(p);
          setPage(1);
        }}
        labelAnnules="Montrer aussi les séances annulées"
      />
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>

      {status === "loading" && <LoadingState label="Chargement des séances…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={filtre ? "Aucune séance sur cette période." : "Aucune séance enregistrée."} />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-navy/5 rounded-2xl border border-navy/10 bg-white">
            {data.map((s) => (
              <li key={s.id} className="p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-navy">{s.intitule}</p>
                    <p className="text-xs text-navy/60">
                      {formatDate(s.date)}, {s.debut} à {s.fin} · {s.classe ? `${s.classe.codeClasse} · ` : ""}
                      {s.effectif} participant(s)
                    </p>
                    {s.consommations.length > 0 && (
                      <p className="mt-1 break-words text-xs text-navy/70">
                        Consommé :{" "}
                        {s.consommations.map((c) => `${c.designation} (${formatQuantite(c.quantite, c.unite)})`).join(", ")}
                      </p>
                    )}
                    {s.observations && (
                      <p className="mt-1 whitespace-pre-line break-words text-xs text-navy/70">{s.observations}</p>
                    )}
                    {s.motifAnnulation && (
                      <p className="mt-1 break-words text-xs text-navy/70">Motif : {s.motifAnnulation}</p>
                    )}
                  </div>
                  {s.annuleeLe ? (
                    <span className="flex-shrink-0">
                      <StatusBadge label="Annulée" className={BADGE_NEUTRE} />
                    </span>
                  ) : (
                    l.peutSaisir &&
                    aAnnuler !== s.id && (
                      <button
                        type="button"
                        onClick={() => {
                          reset();
                          setSucces("");
                          setAAnnuler(s.id);
                        }}
                        aria-label={`Annuler la séance ${s.intitule} du ${formatDate(s.date)}`}
                        className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
                      >
                        Annuler
                      </button>
                    )
                  )}
                </div>
                {aAnnuler === s.id && (
                  <MotifForm
                    id="motif-seance"
                    label="Pourquoi annuler cette séance ?"
                    hint="Elle restera dans l'historique et ses consommations reviendront en stock."
                    max={TEXTE_MAX}
                    submitLabel="Annuler la séance"
                    cancelLabel="Garder"
                    pending={submitting}
                    error={refus}
                    onSubmit={(motif) => void annuler(s.id, motif)}
                    onCancel={() => setAAnnuler(null)}
                  />
                )}
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="séance(s)" />}
        </>
      )}
    </section>
  );
}
