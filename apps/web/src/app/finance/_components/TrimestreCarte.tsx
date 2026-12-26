"use client";

import { useState } from "react";
import Link from "next/link";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import type { Subvention } from "@/lib/types/subventions";
import { formatMontant } from "../_lib/engagements";
import { API_SUBVENTIONS, badgeSubvention, direEcart, nomTrimestre, PAGE_SUBVENTIONS } from "../_lib/subventions";
import { SubventionForm, type ContenuSubvention } from "./SubventionForm";

/** Un trimestre de l'exercice : son état, ou la saisie du montant attendu. */
export function TrimestreCarte({
  exercice,
  trimestre,
  subvention: s,
  gere,
  onSaisi,
}: {
  exercice: number;
  trimestre: number;
  subvention: Subvention | null;
  gere: boolean;
  onSaisi: () => void;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [ouvert, setOuvert] = useState(false);

  async function saisir({ observations, ...contenu }: ContenuSubvention) {
    const cree = await run<Subvention>(API_SUBVENTIONS, "POST", {
      exercice,
      trimestre,
      ...contenu,
      observations: observations ?? undefined,
    });
    if (cree) onSaisi();
  }

  const ecart = s && direEcart(s.ecart);
  return (
    <li className="rounded-2xl border border-navy/10 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-navy">{nomTrimestre(trimestre)}</h3>
        {s && <StatusBadge {...badgeSubvention(s)} />}
      </div>
      {s && ecart ? (
        <>
          <dl className="mt-3 space-y-1 text-sm">
            {[
              ["Attendu", formatMontant(s.montantAttendu)],
              ["Reçu", formatMontant(s.montantRecu)],
              [ecart.label, ecart.montant],
              ["Échéance", formatDate(s.dateEcheance)],
            ].map(([label, valeur]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="text-navy/60">{label}</dt>
                <dd className="text-right font-medium tabular-nums text-navy">{valeur}</dd>
              </div>
            ))}
          </dl>
          <Link href={`${PAGE_SUBVENTIONS}/${s.id}`} className={`${SECONDARY_BUTTON_CLASS} mt-4 w-full`}>
            {gere ? "Voir et saisir les versements" : "Voir les versements"}
          </Link>
        </>
      ) : ouvert ? (
        <SubventionForm
          exercice={exercice}
          trimestre={trimestre}
          pending={submitting}
          error={error}
          onSubmit={saisir}
          onCancel={() => {
            reset();
            setOuvert(false);
          }}
        />
      ) : (
        <>
          <p className="mt-2 text-sm text-navy/60">Aucun montant attendu saisi.</p>
          {gere && (
            <button
              type="button"
              onClick={() => setOuvert(true)}
              aria-label={`Saisir le montant attendu du ${nomTrimestre(trimestre)}`}
              className={`${SECONDARY_BUTTON_CLASS} mt-4 w-full`}
            >
              Saisir le montant attendu
            </button>
          )}
        </>
      )}
    </li>
  );
}
