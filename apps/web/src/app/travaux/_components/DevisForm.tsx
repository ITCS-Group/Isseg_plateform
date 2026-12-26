"use client";

import { useRef, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { formatMontant, lireMontant } from "@/app/finance/_lib/engagements";
import { LIBELLE_LIGNE_MAX, LIGNES_MAX } from "../_lib/travaux";
import { totalDevis } from "../_lib/devis";

export interface LigneSaisie {
  libelle: string;
  quantite: string;
  prixUnitaire: string;
}

const LIGNE_VIDE = { libelle: "", quantite: "1", prixUnitaire: "" };

/** Devis en lignes ; le total affiché aide à relire, l'API recalcule chaque montant. */
export function DevisForm({
  submitting,
  onSubmit,
}: {
  submitting: boolean;
  onSubmit: (lignes: LigneSaisie[]) => void;
}) {
  const prochaineCle = useRef(1);
  const [lignes, setLignes] = useState([{ cle: 0, ...LIGNE_VIDE }]);
  const [manque, setManque] = useState("");

  const lues = lignes.map((l) => ({
    libelle: l.libelle.trim(),
    quantite: lireMontant(l.quantite),
    prixUnitaire: lireMontant(l.prixUnitaire),
  }));
  const completes = lues.filter((l): l is LigneSaisie => !!l.quantite && !!l.prixUnitaire);
  const total = totalDevis(completes);

  /** Le message d'une ligne incomplète ne vaut plus dès que le devis change. */
  function changer(suivantes: typeof lignes) {
    setLignes(suivantes);
    setManque("");
  }

  function modifier(cle: number, champ: keyof LigneSaisie, valeur: string) {
    changer(lignes.map((l) => (l.cle === cle ? { ...l, [champ]: valeur } : l)));
  }

  function soumettre(e: FormEvent) {
    e.preventDefault();
    const fautive = lues.findIndex((l) => !l.libelle || !l.quantite || !l.prixUnitaire);
    setManque(
      fautive >= 0
        ? `Ligne ${fautive + 1} : indiquez le libellé, la quantité et le prix, avec deux décimales au plus.`
        : "",
    );
    if (fautive < 0 && !submitting) onSubmit(completes);
  }

  return (
    <form onSubmit={soumettre} noValidate className="mt-3">
      <fieldset disabled={submitting} className="min-w-0">
        <ol className="space-y-3">
          {lignes.map((l, i) => (
            <li key={l.cle} className="rounded-xl border border-navy/10 bg-page p-3">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_7rem_11rem]">
                <Field label={`Ligne ${i + 1}`} htmlFor={`libelle-${l.cle}`} required>
                  <input
                    id={`libelle-${l.cle}`}
                    maxLength={LIBELLE_LIGNE_MAX}
                    value={l.libelle}
                    onChange={(e) => modifier(l.cle, "libelle", e.target.value)}
                    placeholder="Fourniture ou main-d'œuvre"
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="Quantité" htmlFor={`quantite-${l.cle}`} required>
                  <input
                    id={`quantite-${l.cle}`}
                    inputMode="decimal"
                    autoComplete="off"
                    value={l.quantite}
                    onChange={(e) => modifier(l.cle, "quantite", e.target.value)}
                    className={INPUT_CLASS}
                  />
                </Field>
                <Field label="Prix unitaire (GNF)" htmlFor={`prix-${l.cle}`} required>
                  <input
                    id={`prix-${l.cle}`}
                    inputMode="decimal"
                    autoComplete="off"
                    value={l.prixUnitaire}
                    onChange={(e) => modifier(l.cle, "prixUnitaire", e.target.value)}
                    className={INPUT_CLASS}
                  />
                </Field>
              </div>
              {lignes.length > 1 && (
                <button
                  type="button"
                  onClick={() => changer(lignes.filter((x) => x.cle !== l.cle))}
                  aria-label={`Retirer la ligne ${i + 1}`}
                  className="mt-2 inline-flex items-center gap-1 py-1 text-sm text-navy/70 hover:text-navy"
                >
                  <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                  Retirer
                </button>
              )}
            </li>
          ))}
        </ol>
        {lignes.length < LIGNES_MAX && (
          <button
            type="button"
            onClick={() => changer([...lignes, { cle: prochaineCle.current++, ...LIGNE_VIDE }])}
            className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
          >
            <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
            Ajouter une ligne
          </button>
        )}
      </fieldset>
      <p className="mt-4 text-sm text-navy" aria-live="polite">
        Total du devis : <span className="font-semibold tabular-nums">{formatMontant(total)}</span>
        {completes.length < lignes.length && " (lignes complètes seulement)"}
      </p>
      {manque && (
        <p className="mt-3 text-sm text-status-red" role="alert">
          {manque}
        </p>
      )}
      <button type="submit" disabled={submitting} className={`${PRIMARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}>
        {submitting ? "Envoi…" : "Soumettre le devis"}
      </button>
    </form>
  );
}
