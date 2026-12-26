"use client";

import { useState } from "react";
import { Check, Circle, Eye, EyeOff } from "lucide-react";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";

/** Miroir des règles de CreateUserDto et ChangePasswordDto (API). */
const REGLES = [
  { libelle: "8 caractères", ok: (v: string) => v.length >= 8 },
  { libelle: "une majuscule", ok: (v: string) => /[A-Z]/.test(v) },
  { libelle: "une minuscule", ok: (v: string) => /[a-z]/.test(v) },
  { libelle: "un chiffre", ok: (v: string) => /\d/.test(v) },
];

/**
 * Nouveau mot de passe, à afficher pour le relire. `new-password` évite que le
 * navigateur y mette celui de la personne connectée.
 */
export function ChampMotDePasse({
  id,
  label,
  value,
  onChange,
  regles = false,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (valeur: string) => void;
  /** Impose et affiche les règles ; inutile sur la confirmation. */
  regles?: boolean;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <Field label={label} htmlFor={id} required>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
          required
          {...(regles
            ? {
                pattern: "(?=.*[a-z])(?=.*[A-Z])(?=.*\\d).{8,}",
                title: "8 caractères au moins, avec une majuscule, une minuscule et un chiffre",
              }
            : {})}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          aria-describedby={regles ? `${id}-regles` : undefined}
          className={`${INPUT_CLASS} pr-11`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          disabled={disabled}
          aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          className="absolute bottom-0 right-0 top-1 flex w-11 items-center justify-center text-navy/60 hover:text-navy"
        >
          {visible ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
        </button>
      </div>
      {regles && (
        <ul id={`${id}-regles`} className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {REGLES.map((r) => {
            const ok = r.ok(value);
            return (
              <li key={r.libelle} className={`flex items-center gap-1 ${ok ? "text-status-green" : "text-navy/60"}`}>
                {ok ? <Check size={12} aria-hidden="true" /> : <Circle size={8} aria-hidden="true" />}
                {r.libelle}
                {ok && <span className="sr-only"> : respecté</span>}
              </li>
            );
          })}
        </ul>
      )}
    </Field>
  );
}
