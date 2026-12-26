"use client";

import { useState, type FormEvent } from "react";
import type { ConstaterPreuveBody, PreuvePaiement, StatutDossier } from "@/lib/types/inscriptions";
import { formatDate, formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { formatGnf } from "@/app/bibliotheque/_lib/labels";
import {
  DANGER_BUTTON_CLASS,
  DetailItem,
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  StatusBadge,
} from "@/app/bibliotheque/_components/ui";
import { aujourdhui } from "../_lib/inscriptions";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Miroir du `@MinLength` d'AnnulerPreuvePaiementDto. */
const MOTIF_MIN = 10;

/**
 * Reçu de paiement Parcoursup. L'ISSEG n'encaisse rien : la Scolarité constate
 * le reçu émis par parcoursupguinee.org, sur un dossier en traitement ou déjà
 * inscrit. Une erreur se corrige par annulation motivée, puis nouvelle saisie.
 */
export function PreuvePaiementSection({
  dossierId,
  statut,
  preuves,
  peutSaisir,
  onChanged,
}: {
  dossierId: string;
  statut: StatutDossier;
  preuves: PreuvePaiement[];
  peutSaisir: boolean;
  onChanged: () => void;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [reference, setReference] = useState("");
  const [datePaiement, setDatePaiement] = useState("");
  const [montant, setMontant] = useState("");
  const [annulation, setAnnulation] = useState(false);
  const [motif, setMotif] = useState("");

  const base = `/dossiers-inscription/${dossierId}/preuves-paiement`;
  const enVigueur = preuves.find((p) => p.enVigueur);
  const annulees = preuves.filter((p) => !p.enVigueur);
  const saisieOuverte = statut === "EN_TRAITEMENT" || statut === "INSCRIT";

  async function constater(e: FormEvent) {
    e.preventDefault();
    const body: ConstaterPreuveBody = { referenceRecu: reference, datePaiement };
    if (montant) body.montant = Number(montant);
    if (await run(base, "POST", body)) {
      setReference("");
      setDatePaiement("");
      setMontant("");
      onChanged();
    }
  }

  async function annuler(e: FormEvent) {
    e.preventDefault();
    if (!enVigueur) return;
    if (await run(`${base}/${enVigueur.id}/annulation`, "POST", { motif: motif.trim() })) {
      setAnnulation(false);
      setMotif("");
      onChanged();
    }
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-paiement">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titre-paiement" className="text-base font-semibold text-navy">
          Paiement Parcoursup
        </h2>
        <StatusBadge
          label={enVigueur ? "Reçu constaté" : "Non constaté"}
          className={enVigueur ? "bg-status-green/10 text-status-green" : "bg-status-orange/10 text-status-orange"}
        />
      </div>

      {enVigueur && (
        <>
          <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <DetailItem label="Référence du reçu">{enVigueur.referenceRecu}</DetailItem>
            <DetailItem label="Payé le">{formatDate(enVigueur.datePaiement)}</DetailItem>
            <DetailItem label="Montant">
              {enVigueur.montant === null ? "Non indiqué" : formatGnf(enVigueur.montant)}
            </DetailItem>
            <DetailItem label="Constaté le">{formatDateTime(enVigueur.saisieLe)}</DetailItem>
          </dl>
          {peutSaisir && !annulation && (
            <button
              type="button"
              onClick={() => {
                reset();
                setAnnulation(true);
              }}
              className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
            >
              Annuler ce reçu
            </button>
          )}
          {peutSaisir && annulation && (
            <Formulaire onSubmit={annuler} className="mt-3 rounded-xl border border-status-red/30 bg-status-red/5 p-3">
              <Field
                label="Motif de l'annulation"
                htmlFor="motif-annulation"
                required
                hint={`${MOTIF_MIN} caractères au moins. Le reçu reste dans l'historique.`}
              >
                <input
                  id="motif-annulation"
                  required
                  minLength={MOTIF_MIN}
                  maxLength={500}
                  value={motif}
                  onChange={(e) => setMotif(e.target.value)}
                  disabled={submitting}
                  className={INPUT_CLASS}
                />
              </Field>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <button
                  type="submit"
                  disabled={submitting}
                  className={DANGER_BUTTON_CLASS}
                >
                  {submitting ? "Annulation…" : "Annuler le reçu"}
                </button>
                <button
                  type="button"
                  onClick={() => setAnnulation(false)}
                  disabled={submitting}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  Garder le reçu
                </button>
              </div>
            </Formulaire>
          )}
        </>
      )}

      {!enVigueur && !saisieOuverte && (
        <p className="mt-2 text-sm text-navy/60">
          {statut === "REJETE"
            ? "Aucun reçu constaté sur ce dossier."
            : "Le reçu se constate une fois le dossier pris en traitement."}
        </p>
      )}
      {!enVigueur && saisieOuverte && !peutSaisir && (
        <p className="mt-2 text-sm text-navy/60">Seule la Scolarité constate un reçu de paiement.</p>
      )}
      {!enVigueur && saisieOuverte && peutSaisir && (
        <Formulaire onSubmit={constater} className="mt-3">
          <p className="text-sm text-navy/60">
            Recopiez le reçu délivré par parcoursupguinee.org. L&rsquo;ISSEG n&rsquo;encaisse pas ces frais.
          </p>
          <fieldset disabled={submitting} className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
            <legend className="sr-only">Reçu de paiement</legend>
            <Field label="Référence du reçu" htmlFor="reference" required>
              <input
                id="reference"
                required
                minLength={3}
                maxLength={100}
                autoComplete="off"
                value={reference}
                onChange={(e) => setReference(e.target.value.toUpperCase())}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Date de paiement" htmlFor="date-paiement" required>
              <input
                id="date-paiement"
                type="date"
                required
                max={aujourdhui()}
                value={datePaiement}
                onChange={(e) => setDatePaiement(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Montant (GNF)" htmlFor="montant" hint="S'il figure sur le reçu.">
              <input
                id="montant"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={montant}
                onChange={(e) => setMontant(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
          </fieldset>
          <button type="submit" disabled={submitting} className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}>
            {submitting ? "Enregistrement…" : "Constater le reçu"}
          </button>
        </Formulaire>
      )}

      {error && <ErrorState message={error} />}

      {annulees.length > 0 && (
        <details className="mt-3 text-sm text-navy/70">
          <summary className="cursor-pointer font-medium text-navy">Reçus annulés ({annulees.length})</summary>
          <ul className="mt-2 space-y-1">
            {annulees.map((p) => (
              <li key={p.id} className="break-words">
                {p.referenceRecu}, annulé le {formatDateTime(p.annuleeLe)} : {p.motifAnnulation}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
