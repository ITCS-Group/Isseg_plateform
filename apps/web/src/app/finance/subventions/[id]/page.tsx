"use client";

import { useEffect, useState } from "react";
import { changedFields, formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import {
  DetailItem,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { useAuthStore } from "@/lib/auth";
import type { Subvention, SubventionDetail } from "@/lib/types/subventions";
import { ReceptionForm, type ContenuReception } from "../../_components/ReceptionForm";
import { SubventionForm, type ContenuSubvention } from "../../_components/SubventionForm";
import { formatMontant } from "../../_lib/engagements";
import {
  API_SUBVENTIONS,
  badgeSubvention,
  direEcart,
  gereSubventions,
  nomTrimestre,
  PAGE_SUBVENTIONS,
  TEXTE_SUBVENTION_MAX,
} from "../../_lib/subventions";

/** Un trimestre et ses versements — GET /subventions-trimestrielles/:id. Rien ne se supprime : un versement s'annule. */
export default function SubventionPage({ params }: { params: { id: string } }) {
  const { accessToken, user } = useAuthStore();
  const chemin = `${API_SUBVENTIONS}/${encodeURIComponent(params.id)}`;
  const { data: s, status, error, reload, setData } = useResource<SubventionDetail>(chemin, accessToken);
  const { submitting, error: refus, run, reset } = useSubmit();
  const [succes, setSucces] = useState("");
  /** « modifier », « recevoir », ou l'identifiant du versement à annuler. */
  const [mode, setMode] = useState<string | null>(null);

  // Une autre version rend caducs le refus affiché et l'action en cours.
  useEffect(() => {
    reset();
    setMode(null);
  }, [s?.version, reset]);

  if (!s) {
    return (
      <div>
        <BackLink href={PAGE_SUBVENTIONS} label="Retour aux subventions" />
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du trimestre…" />
        )}
      </div>
    );
  }

  const gere = gereSubventions(user?.roles ?? []);
  const ecart = direEcart(s.ecart);

  function choisir(suivant: string | null) {
    reset();
    setSucces("");
    setMode(suivant);
  }

  async function modifier(contenu: ContenuSubvention) {
    if (!s) return;
    const { montantAttendu, dateEcheance, observations } = s;
    // « 100 » et « 100.00 » sont le même montant ; l'API refuse une modification sans changement.
    const meme = formatMontant(contenu.montantAttendu) === formatMontant(montantAttendu);
    const change = changedFields(
      { montantAttendu, dateEcheance, observations },
      { ...contenu, montantAttendu: meme ? montantAttendu : contenu.montantAttendu },
    );
    if (Object.keys(change).length === 0) return choisir(null);
    const r = await run<Subvention>(chemin, "PATCH", { version: s.version, ...change });
    if (!r) return;
    setData({ ...s, ...r });
    setSucces("Montant attendu et échéance mis à jour.");
  }

  async function agir(suite: string, corps: object, message: string) {
    if (!s) return;
    const r = await run<SubventionDetail>(`${chemin}/receptions${suite}`, "POST", { version: s.version, ...corps });
    if (!r) return;
    setData(r);
    setSucces(message);
  }

  return (
    <div>
      <BackLink href={`${PAGE_SUBVENTIONS}?exercice=${s.exercice}`} label={`Retour à l'exercice ${s.exercice}`} />
      <div className="mt-3">
        <PageHeader
          title={`Subvention du ${nomTrimestre(s.trimestre)} ${s.exercice}`}
          description={`Attendue au plus tard le ${formatDate(s.dateEcheance)}`}
          action={<StatusBadge {...badgeSubvention(s)} />}
        />
      </div>
      <div aria-live="polite">{succes && <SuccessMessage>{succes}</SuccessMessage>}</div>
      {status === "error" && <ErrorState message={error} onRetry={reload} />}

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-label="Montants">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <DetailItem label="Attendu">{formatMontant(s.montantAttendu)}</DetailItem>
          <DetailItem label="Reçu">{formatMontant(s.montantRecu)}</DetailItem>
          <DetailItem label={ecart.label}>
            <span className="font-semibold">{ecart.montant}</span>
          </DetailItem>
          {s.observations && (
            <div className="sm:col-span-3">
              <DetailItem label="Observations">
                <span className="whitespace-pre-line">{s.observations}</span>
              </DetailItem>
            </div>
          )}
        </dl>
        {gere &&
          (mode === "modifier" ? (
            <SubventionForm
              exercice={s.exercice}
              trimestre={s.trimestre}
              initial={s}
              pending={submitting}
              error=""
              onSubmit={modifier}
              onCancel={() => choisir(null)}
            />
          ) : (
            <button
              type="button"
              onClick={() => choisir("modifier")}
              disabled={submitting}
              className={`${SECONDARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
            >
              Modifier le montant ou l&rsquo;échéance
            </button>
          ))}
      </section>

      <section
        aria-labelledby="titre-versements"
        className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
      >
        <h2 id="titre-versements" className="text-base font-semibold text-navy">
          Versements reçus
        </h2>
        {s.receptions.length === 0 && <p className="mt-1 text-sm text-navy/60">Aucun versement enregistré.</p>}
        <ul className="mt-3 divide-y divide-navy/5">
          {s.receptions.map((r) => (
            <li key={r.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className={`text-sm font-medium tabular-nums text-navy ${r.annuleeLe ? "line-through" : ""}`}>
                    {formatMontant(r.montant)}
                  </p>
                  <p className="mt-0.5 break-words text-xs text-navy/60">
                    Reçu le {formatDate(r.dateReception)}
                    {r.reference && ` · ${r.reference}`}
                    {r.ordreRecettesId && " · relié à un ordre de recettes"}
                  </p>
                  {r.observations && (
                    <p className="mt-0.5 whitespace-pre-line break-words text-sm text-navy/70">{r.observations}</p>
                  )}
                  {r.annuleeLe && (
                    <p className="mt-0.5 break-words text-sm text-status-red">
                      Annulé le {formatDate(r.annuleeLe)} : {r.motifAnnulation}
                    </p>
                  )}
                </div>
                {gere && !r.annuleeLe && mode !== r.id && (
                  <button
                    type="button"
                    onClick={() => choisir(r.id)}
                    disabled={submitting}
                    aria-label={`Annuler le versement de ${formatMontant(r.montant)}`}
                    className={`${SECONDARY_BUTTON_CLASS} shrink-0`}
                  >
                    Annuler ce versement
                  </button>
                )}
              </div>
              {mode === r.id && (
                <MotifForm
                  id="motif-versement"
                  label="Motif de l'annulation"
                  hint="Le montant est retiré du total reçu. Le versement et le motif restent visibles."
                  max={TEXTE_SUBVENTION_MAX}
                  submitLabel="Confirmer l'annulation"
                  cancelLabel="Revenir"
                  pending={submitting}
                  error=""
                  onSubmit={(motif) => agir(`/${r.id}/annulation`, { motif }, "Versement annulé.")}
                  onCancel={() => choisir(null)}
                />
              )}
            </li>
          ))}
        </ul>
        {gere &&
          (mode === "recevoir" ? (
            <ReceptionForm
              exercice={s.exercice}
              pending={submitting}
              onSubmit={(contenu: ContenuReception) => agir("", contenu, "Versement enregistré.")}
              onCancel={() => choisir(null)}
            />
          ) : (
            <button
              type="button"
              onClick={() => choisir("recevoir")}
              disabled={submitting}
              className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
            >
              Enregistrer un versement
            </button>
          ))}
      </section>
      <ErreurAction
        message={refus}
        onRefresh={() => {
          setSucces("");
          reload();
        }}
        refreshing={status === "loading"}
        label="Actualiser le trimestre"
      />
    </div>
  );
}
