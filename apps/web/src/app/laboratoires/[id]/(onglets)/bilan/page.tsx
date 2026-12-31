"use client";

import { useState, type FormEvent } from "react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { DetailItem, Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { formatDuree } from "@/app/energie/_lib/energie";
import { aujourdhui } from "@/app/scolarite/_lib/inscriptions";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { useAuthStore } from "@/lib/auth";
import type { BilanLaboratoire } from "@/lib/types/laboratoires";
import { useLaboratoire } from "../../../_components/LaboratoireCourant";
import { API_LABORATOIRES, formatQuantite } from "../../../_lib/laboratoires";

/** Du 1er octobre au jour même : l'année universitaire en cours. */
function anneeEnCours() {
  const au = aujourdhui();
  const annee = Number(au.slice(0, 4)) - (au.slice(5) < "10-01" ? 1 : 0);
  return { du: `${annee}-10-01`, au };
}

/** Bilan d'une période, pour le rapport annuel — GET /laboratoires/:id/bilan. */
export default function BilanPage() {
  const { accessToken } = useAuthStore();
  const { laboratoire: l } = useLaboratoire();
  const [saisie, setSaisie] = useState(anneeEnCours);
  const [periode, setPeriode] = useState(saisie);
  const {
    data: b,
    status,
    error,
    reload,
  } = useResource<BilanLaboratoire>(`${API_LABORATOIRES}/${l.id}/bilan?${new URLSearchParams(periode)}`, accessToken);

  function afficher(e: FormEvent) {
    e.preventDefault();
    setPeriode(saisie);
  }

  return (
    <section aria-labelledby="titre-bilan" className="mt-6">
      <h2 id="titre-bilan" className="text-base font-semibold text-navy">
        Bilan d&rsquo;une période
      </h2>
      <Formulaire
        onSubmit={afficher}
        className="mt-3 flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-4 sm:flex-row sm:items-end"
      >
        <div className="min-w-0 flex-1">
          <Field label="Du" htmlFor="bilan-du">
            <input
              id="bilan-du"
              type="date"
              required
              max={saisie.au}
              value={saisie.du}
              onChange={(e) => setSaisie({ ...saisie, du: e.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        <div className="min-w-0 flex-1">
          <Field label="Au" htmlFor="bilan-au">
            <input
              id="bilan-au"
              type="date"
              required
              min={saisie.du}
              value={saisie.au}
              onChange={(e) => setSaisie({ ...saisie, au: e.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        <button type="submit" className={SECONDARY_BUTTON_CLASS}>
          Afficher
        </button>
      </Formulaire>
      {status === "loading" && <LoadingState label="Calcul du bilan…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && b && (
        <>
          <p className="mt-4 text-sm text-navy/60">
            Du {formatDate(b.du)} au {formatDate(b.au)}. Stock et matériel : situation d&rsquo;aujourd&rsquo;hui.
          </p>
          <div className="mt-2 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <DetailItem label="Séances tenues">{b.seances}</DetailItem>
              <DetailItem label="Durée totale">{formatDuree(b.minutes)}</DetailItem>
              <DetailItem label="Participations">{b.participations}</DetailItem>
              <DetailItem label="Matériel">
                {b.equipementsQuantite}
                {b.equipementsEnPanne > 0 && `, dont ${b.equipementsEnPanne} en panne`}
              </DetailItem>
            </dl>
          </div>

          <h3 className="mt-6 text-sm font-semibold text-navy">Séances par classe</h3>
          {b.parClasse.length === 0 ? (
            <p className="mt-2 text-sm text-navy/60">Aucune séance sur cette période.</p>
          ) : (
            <ul className="mt-2 divide-y divide-navy/5 rounded-2xl border border-navy/10 bg-white">
              {b.parClasse.map((x) => (
                <li
                  key={x.classe?.id ?? "sans"}
                  className="flex flex-col gap-1 p-4 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0 break-words font-medium text-navy">
                    {x.classe ? `${x.classe.codeClasse}, ${x.classe.libelle}` : "Sans classe précisée"}
                  </span>
                  <span className="flex-shrink-0 text-navy/70">
                    {x.seances} séance(s), {x.participations} participation(s)
                  </span>
                </li>
              ))}
            </ul>
          )}

          <h3 className="mt-6 text-sm font-semibold text-navy">Consommables</h3>
          {b.consommables.length === 0 ? (
            <p className="mt-2 text-sm text-navy/60">Aucun mouvement sur cette période.</p>
          ) : (
            <ul className="mt-2 divide-y divide-navy/5 rounded-2xl border border-navy/10 bg-white">
              {b.consommables.map((c) => (
                <li key={c.id} className="p-4">
                  <p className="break-words text-sm font-medium text-navy">{c.designation}</p>
                  <dl className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <DetailItem label="Entrées">{formatQuantite(c.entrees, c.unite)}</DetailItem>
                    <DetailItem label="En séance">{formatQuantite(c.seances, c.unite)}</DetailItem>
                    <DetailItem label="Autres sorties">{formatQuantite(c.autresSorties, c.unite)}</DetailItem>
                    <DetailItem label="Stock actuel">{formatQuantite(c.stock, c.unite)}</DetailItem>
                  </dl>
                </li>
              ))}
            </ul>
          )}
          {b.consommablesTotal > b.consommables.length && (
            <p className="mt-2 text-xs text-navy/60">
              {b.consommables.length} consommables affichés sur {b.consommablesTotal}. Choisissez une période plus courte.
            </p>
          )}
        </>
      )}
    </section>
  );
}
