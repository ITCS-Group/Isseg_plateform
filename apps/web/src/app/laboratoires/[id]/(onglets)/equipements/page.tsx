"use client";

import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { BADGE_A_FAIRE } from "@/components/diplomes/signataire";
import { useAuthStore } from "@/lib/auth";
import type { Equipement } from "@/lib/types/laboratoires";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EquipementForm } from "../../../_components/EquipementForm";
import { useLaboratoire } from "../../../_components/LaboratoireCourant";
import { Recherche } from "../../../_components/Recherche";
import { API_LABORATOIRES } from "../../../_lib/laboratoires";

/** Matériel à l'inventaire, en panne ou sorti — GET /laboratoires/:id/equipements. */
export default function EquipementsPage() {
  const { accessToken } = useAuthStore();
  const { laboratoire: l, recharger } = useLaboratoire();
  const [q, setQ] = useState("");
  const [etat, setEtat] = useState("");
  /** Formulaire ouvert : « ajout », l'identifiant d'un matériel, ou aucun. */
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [succes, setSucces] = useState("");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<Equipement>(
    `${API_LABORATOIRES}/${l.id}/equipements`,
    { token: accessToken, limit: 20, params: { ...(q && { q }), ...(etat && { etat }) }, enabled: !!accessToken },
  );

  function choisir(formulaire: string | null) {
    setSucces("");
    setOuvert(formulaire);
  }

  function fait(message: string) {
    setSucces(message);
    setOuvert(null);
    refetch();
    recharger();
  }

  return (
    <section className="mt-6" aria-labelledby="titre-materiel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titre-materiel" className="text-base font-semibold text-navy">
          Matériel
        </h2>
        {l.peutSaisir && ouvert !== "ajout" && (
          <button type="button" onClick={() => choisir("ajout")} className={PRIMARY_BUTTON_CLASS}>
            Ajouter un matériel
          </button>
        )}
      </div>
      {ouvert === "ajout" && <EquipementForm laboratoireId={l.id} onDone={fait} onCancel={() => choisir(null)} />}
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>

      <div className="mt-3 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Recherche
          q={q}
          onChange={(valeur) => {
            setQ(valeur);
            setPage(1);
          }}
        />
        <Field label="État" htmlFor="filtre-etat">
          <select
            id="filtre-etat"
            value={etat}
            onChange={(e) => {
              setEtat(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">À l&rsquo;inventaire</option>
            <option value="EN_PANNE">Avec une panne</option>
            <option value="SORTI">Sorti de l&rsquo;inventaire</option>
          </select>
        </Field>
      </div>

      {status === "loading" && <LoadingState label="Chargement du matériel…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && (
        <EmptyState message={q || etat ? "Aucun matériel ne correspond." : "Aucun matériel à l'inventaire."} />
      )}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-navy/5 rounded-2xl border border-navy/10 bg-white">
            {data.map((e) => (
              <li key={e.id} className="p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-navy">
                      <span className="min-w-0 break-words">{e.designation}</span>
                      {e.enPanne > 0 && <StatusBadge label={`${e.enPanne} en panne`} className={BADGE_A_FAIRE} />}
                    </p>
                    <p className="text-xs text-navy/60">
                      {e.quantite > 0 ? `Quantité : ${e.quantite}` : "Sorti de l'inventaire"}
                    </p>
                    {e.observations && (
                      <p className="mt-1 whitespace-pre-line break-words text-xs text-navy/70">{e.observations}</p>
                    )}
                  </div>
                  {l.peutSaisir && ouvert !== e.id && (
                    <button
                      type="button"
                      onClick={() => choisir(e.id)}
                      aria-label={`Corriger ${e.designation}`}
                      className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
                    >
                      Corriger
                    </button>
                  )}
                </div>
                {ouvert === e.id && (
                  <EquipementForm laboratoireId={l.id} initial={e} onDone={fait} onCancel={() => choisir(null)} />
                )}
              </li>
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="matériel(s)" />}
        </>
      )}
    </section>
  );
}
