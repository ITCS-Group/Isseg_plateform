"use client";

import { useState, type FormEvent } from "react";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { DetailItem, Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { formatMontant } from "@/app/finance/_lib/engagements";
import { useAuthStore } from "@/lib/auth";
import type { BilanEnergie } from "@/lib/types/energie";
import { API_GROUPES, debutDuJour, finDuJour, formatDuree, formatLitres, heureLocale } from "../_lib/energie";
import { Formulaire } from "@/components/formulaire/Formulaire";

const JOUR_MS = 86_400_000;
const jour = (date: Date) => heureLocale(date).slice(0, 10);

/** Carburant et coupures d'une période, au choix — GET /groupes-electrogenes/:id/bilan. */
export function Bilan({ groupeId }: { groupeId: string }) {
  const { accessToken } = useAuthStore();
  const [saisie, setSaisie] = useState(() => ({
    du: jour(new Date(Date.now() - 30 * JOUR_MS)),
    au: jour(new Date()),
  }));
  const [periode, setPeriode] = useState(saisie);
  const params = new URLSearchParams({ du: debutDuJour(periode.du), au: finDuJour(periode.au) });
  const { data: b, status, error, reload } = useResource<BilanEnergie>(
    `${API_GROUPES}/${groupeId}/bilan?${params}`,
    accessToken,
  );

  function afficher(e: FormEvent) {
    e.preventDefault();
    setPeriode(saisie);
  }

  return (
    <section aria-labelledby="titre-bilan" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-bilan" className="text-base font-semibold text-navy">
        Bilan
      </h2>
      <Formulaire onSubmit={afficher} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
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
          <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DetailItem label="Consommation estimée">
              {b.consommationLitres ? (
                <span className="font-semibold">{formatLitres(b.consommationLitres)}</span>
              ) : (
                "Deux relevés au moins sont nécessaires"
              )}
            </DetailItem>
            <DetailItem label="Niveau au début et à la fin">
              {b.niveauDebutLitres && b.niveauFinLitres
                ? `${formatLitres(b.niveauDebutLitres)}, puis ${formatLitres(b.niveauFinLitres)}`
                : "Aucun relevé"}
            </DetailItem>
            <DetailItem label="Livraisons">
              {b.approvisionnements.nombre === 0
                ? "Aucune"
                : `${b.approvisionnements.nombre}, soit ${formatLitres(b.approvisionnements.litres)} et ${formatMontant(b.approvisionnements.montant)}`}
            </DetailItem>
            <DetailItem label="Coupures avec ce groupe">
              {b.coupures.nombre === 0
                ? "Aucune"
                : `${b.coupures.nombre}, soit ${formatDuree(b.coupures.dureeTotaleMinutes)}${b.coupures.enCours ? `, dont ${b.coupures.enCours} en cours` : ""}`}
            </DetailItem>
          </dl>
          <p className="mt-3 text-xs text-navy/60">
            La consommation est estimée d&rsquo;après les relevés : plus ils sont réguliers, plus elle est juste.
          </p>
        </>
      )}
    </section>
  );
}
