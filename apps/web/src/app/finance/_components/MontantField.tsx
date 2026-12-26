import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { formatMontant, lireMontant } from "../_lib/engagements";
import { Exigence } from "@/components/formulaire/Formulaire";

/** Montant en francs guinéens, relu avec ses séparateurs : un zéro de trop se voit avant l'envoi. */
export function MontantField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (saisie: string) => void;
  disabled?: boolean;
}) {
  const montant = lireMontant(value);
  const invalide = !!value.trim() && !montant;
  return (
    <Field label={label} htmlFor={id} required>
      <input
        id={id}
        required
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        aria-describedby={`${id}-lu`}
        aria-invalid={invalide}
        className={INPUT_CLASS}
      />
      <Exigence pour={id} manque={invalide} message="Corrigez ce montant." />
      <p id={`${id}-lu`} className={`mt-1 text-xs ${invalide ? "text-status-red" : "text-navy/60"}`}>
        {montant
          ? `Soit ${formatMontant(montant)}`
          : invalide
            ? "Montant positif attendu, avec deux décimales au plus."
            : "Exemple : 1 500 000"}
      </p>
    </Field>
  );
}
