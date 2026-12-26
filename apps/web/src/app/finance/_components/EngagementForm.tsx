"use client";

import { useState, type FormEvent } from "react";
import { useAuthStore } from "@/lib/auth";
import type { ContenuEngagement, TypeDepense } from "@/lib/types/engagements";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { formatMontant, lireMontant, montantSaisi } from "../_lib/engagements";

/** Miroirs des limites de CreerEngagementDto (API). */
const OBJET_MAX = 500;
const BENEFICIAIRE_MAX = 300;
const IMPUTATION_MAX = 100;
const OBSERVATIONS_MAX = 1000;

interface EngagementFormProps {
  initial?: ContenuEngagement;
  /** Type du dossier : reste proposé même s'il a été désactivé depuis. */
  typeActuel?: { id: string; libelle: string } | null;
  submitLabel: string;
  pending: boolean;
  error: string;
  onSubmit: (contenu: ContenuEngagement) => void;
  onCancel?: () => void;
}

/** Contenu d'un dossier d'engagement, à la création ou tant qu'il est modifiable. */
export function EngagementForm({
  initial,
  typeActuel,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: EngagementFormProps) {
  const { accessToken } = useAuthStore();
  const types = usePaginatedFetch<TypeDepense>("/types-depense", {
    token: accessToken,
    limit: 100,
    params: { actif: "true" },
    enabled: !!accessToken,
  });
  const [objet, setObjet] = useState(initial?.objet ?? "");
  const [beneficiaire, setBeneficiaire] = useState(initial?.beneficiaire ?? "");
  const [saisieMontant, setSaisieMontant] = useState(initial ? montantSaisi(initial.montant) : "");
  const [typeDepenseId, setTypeDepenseId] = useState(initial?.typeDepenseId ?? "");
  const [imputation, setImputation] = useState(initial?.imputationBudgetaire ?? "");
  const [observations, setObservations] = useState(initial?.observations ?? "");

  const montant = lireMontant(saisieMontant);
  const complet = !!objet.trim() && !!beneficiaire.trim() && !!montant;
  const proposes = types.data ?? [];
  const choix = typeActuel && !proposes.some((t) => t.id === typeActuel.id) ? [typeActuel, ...proposes] : proposes;

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (!complet || !montant || pending) return;
    onSubmit({
      objet: objet.trim(),
      beneficiaire: beneficiaire.trim(),
      montant,
      imputationBudgetaire: imputation.trim() || null,
      observations: observations.trim() || null,
      typeDepenseId: typeDepenseId || null,
    });
  }

  return (
    <form onSubmit={enregistrer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Objet de la dépense" htmlFor="objet" required wide>
          <textarea
            id="objet"
            required
            rows={2}
            maxLength={OBJET_MAX}
            value={objet}
            onChange={(e) => setObjet(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Bénéficiaire" htmlFor="beneficiaire" hint="Fournisseur ou prestataire." required>
          <input
            id="beneficiaire"
            required
            maxLength={BENEFICIAIRE_MAX}
            autoComplete="off"
            value={beneficiaire}
            onChange={(e) => setBeneficiaire(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Montant (GNF)" htmlFor="montant" required>
          <input
            id="montant"
            required
            inputMode="decimal"
            autoComplete="off"
            value={saisieMontant}
            onChange={(e) => setSaisieMontant(e.target.value)}
            disabled={pending}
            aria-describedby="montant-lu"
            aria-invalid={!!saisieMontant.trim() && !montant}
            className={INPUT_CLASS}
          />
          {/* Relecture du nombre de zéros avant l'envoi. */}
          <p
            id="montant-lu"
            className={`mt-1 text-xs ${saisieMontant.trim() && !montant ? "text-status-red" : "text-navy/60"}`}
          >
            {montant
              ? `Soit ${formatMontant(montant)}`
              : saisieMontant.trim()
                ? "Montant positif attendu, avec deux décimales au plus."
                : "Exemple : 1 500 000"}
          </p>
        </Field>
        <Field label="Type de dépense" htmlFor="type-depense" hint="Il détermine les pièces à joindre.">
          <select
            id="type-depense"
            value={typeDepenseId}
            onChange={(e) => setTypeDepenseId(e.target.value)}
            disabled={pending || types.status !== "ready"}
            className={INPUT_CLASS}
          >
            <option value="">
              {types.status === "loading"
                ? "Chargement…"
                : choix.length === 0
                  ? "Aucun type enregistré"
                  : "Non précisé"}
            </option>
            {choix.map((t) => (
              <option key={t.id} value={t.id}>
                {t.libelle}
              </option>
            ))}
          </select>
          {types.status === "error" && (
            <p className="mt-1 text-xs text-status-red" role="alert">
              {types.error}{" "}
              <button type="button" onClick={types.refetch} className="font-medium underline">
                Réessayer
              </button>
            </p>
          )}
        </Field>
        <Field label="Imputation budgétaire" htmlFor="imputation" hint="Ligne du budget, si elle est connue.">
          <input
            id="imputation"
            maxLength={IMPUTATION_MAX}
            autoComplete="off"
            value={imputation}
            onChange={(e) => setImputation(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Observations" htmlFor="observations" wide>
          <textarea
            id="observations"
            rows={3}
            maxLength={OBSERVATIONS_MAX}
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      {error && <ErrorState message={error} />}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending || !complet} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Enregistrement…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
            Revenir
          </button>
        )}
      </div>
    </form>
  );
}
