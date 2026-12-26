"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { useAuthStore } from "@/lib/auth";
import type { EngagementDetail } from "@/lib/types/engagements";
import type { Liquidation } from "@/lib/types/liquidations";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatMontant, lireMontant, montantSaisi } from "../_lib/engagements";
import {
  API_LIQUIDATIONS,
  depasse,
  estNul,
  PAGE_LIQUIDATIONS,
  peutLiquider,
  resteALiquider,
  TEXTE_LIQUIDATION_MAX,
} from "../_lib/liquidations";
import { LiquidationsListe } from "./LiquidationsListe";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Bon de liquidation, en une ou plusieurs fois — POST /liquidations-depense. */
function LiquidationForm({
  engagement: d,
  reste,
  onCancel,
}: {
  engagement: EngagementDetail;
  reste: string;
  onCancel: () => void;
}) {
  const router = useRouter();
  const { submitting, error, run, reset } = useSubmit();
  const [saisie, setSaisie] = useState(montantSaisi(reste));
  const [observations, setObservations] = useState("");
  const [erreur, setErreur] = useState("");
  const [relu, setRelu] = useState<string | null>(null);
  // Même clé tant que le contenu ne change pas : un renvoi après une coupure ne crée pas de second bon.
  const envoi = useRef<{ contenu: string; cle?: string }>({ contenu: "" });

  function continuer(e: FormEvent) {
    e.preventDefault();
    const montant = lireMontant(saisie);
    if (!montant) return setErreur("Montant invalide : des chiffres, avec deux décimales au plus.");
    if (depasse(montant, reste)) return setErreur(`Le reste à liquider est de ${formatMontant(reste)}.`);
    setErreur("");
    setRelu(montant);
  }

  async function etablir() {
    const corps = { engagementId: d.id, montant: relu, observations: observations.trim() || undefined };
    const contenu = JSON.stringify(corps);
    if (envoi.current.contenu !== contenu) envoi.current = { contenu, cle: crypto.randomUUID?.() };
    const liquidation = await run<Liquidation>(API_LIQUIDATIONS, "POST", {
      ...corps,
      cleIdempotence: envoi.current.cle,
    });
    if (liquidation) router.push(`${PAGE_LIQUIDATIONS}/${liquidation.id}`);
  }

  return (
    <Formulaire onSubmit={continuer} className="mt-4 rounded-xl border border-navy/10 bg-page p-3">
      <fieldset disabled={relu !== null} className="min-w-0 space-y-4">
        <Field
          label="Montant à liquider (GNF)"
          htmlFor="montant-liquidation"
          required
          hint={`Reste à liquider : ${formatMontant(reste)}.`}
        >
          <input
            id="montant-liquidation"
            required
            inputMode="decimal"
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Observations" htmlFor="observations-liquidation" hint="Facultatif : service fait, facture, réserves.">
          <textarea
            id="observations-liquidation"
            rows={3}
            maxLength={TEXTE_LIQUIDATION_MAX}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      {erreur && (
        <p className="mt-3 text-sm text-status-red" role="alert">
          {erreur}
        </p>
      )}
      {relu === null ? (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Continuer
          </button>
          <button type="button" onClick={onCancel} className={SECONDARY_BUTTON_CLASS}>
            Annuler
          </button>
        </div>
      ) : (
        <>
          <p className="mt-3 text-sm text-navy">
            Liquider {formatMontant(relu)} au profit de {d.beneficiaire} ? Le bon reçoit un numéro et ne se modifie plus.
            L&rsquo;agence comptable prépare ensuite le mandat.
          </p>
          {error && <ErrorState message={error} />}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={etablir} disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
              {submitting ? "Envoi…" : "Établir le bon"}
            </button>
            <button
              type="button"
              onClick={() => {
                reset();
                setRelu(null);
              }}
              disabled={submitting}
              className={SECONDARY_BUTTON_CLASS}
            >
              Corriger
            </button>
          </div>
        </>
      )}
    </Formulaire>
  );
}

/** Liquidations d'un engagement pris en charge, et l'établissement d'un nouveau bon par la DAF. */
export function LiquidationsEngagement({
  engagement: d,
  roles,
}: {
  engagement: EngagementDetail;
  roles: readonly string[];
}) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, refetch } = usePaginatedFetch<Liquidation>(API_LIQUIDATIONS, {
    token: accessToken,
    limit: 100,
    params: { engagementId: d.id },
    enabled: !!accessToken,
  });
  const [ouvert, setOuvert] = useState(false);
  const reste = data ? resteALiquider(d.montant, data) : null;
  // Au-delà d'une page, le reste ne se calcule plus ici : l'API contrôle seule le plafond.
  const complet = !!meta && !!data && meta.total <= data.length;

  return (
    <section aria-labelledby="titre-liquidations" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-liquidations" className="text-base font-semibold text-navy">
        Liquidations
      </h2>
      {status === "loading" && <LoadingState label="Chargement des liquidations…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data && reste !== null && (
        <>
          <p className="mt-1 text-sm text-navy/70">
            {data.length === 0
              ? "Aucun bon de liquidation pour cette dépense."
              : complet &&
                (estNul(reste)
                  ? "La dépense est entièrement liquidée."
                  : `Reste à liquider : ${formatMontant(reste)} sur ${formatMontant(d.montant)}.`)}
          </p>
          {data.length > 0 && <LiquidationsListe liquidations={data} roles={roles} dansEngagement />}
          {peutLiquider(roles) &&
            !estNul(reste) &&
            (ouvert ? (
              <LiquidationForm engagement={d} reste={reste} onCancel={() => setOuvert(false)} />
            ) : (
              <button
                type="button"
                onClick={() => setOuvert(true)}
                className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
              >
                Établir un bon de liquidation
              </button>
            ))}
        </>
      )}
    </section>
  );
}
