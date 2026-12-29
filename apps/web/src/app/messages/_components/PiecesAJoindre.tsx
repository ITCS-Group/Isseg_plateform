"use client";

import { X } from "lucide-react";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { formatTaille } from "@/app/etudiant/_lib/memoire";
import { TYPES_FICHIER_ACCEPTES } from "@/lib/fichiers";
import { PIECES_MAX } from "../_lib/messages";

/** Choix des fichiers à joindre. Rien ne part avant l'envoi du message. */
export function PiecesAJoindre({
  value,
  onChange,
  disabled,
}: {
  value: File[];
  onChange: (fichiers: File[]) => void;
  disabled: boolean;
}) {
  return (
    <div className="min-w-0">
      {value.length < PIECES_MAX && (
        <Field
          label={value.length > 0 ? "Joindre un autre fichier" : "Joindre des fichiers"}
          htmlFor="pieces"
          hint={`Facultatif. PDF ou image, ${PIECES_MAX} fichiers au plus.`}
        >
          <input
            id="pieces"
            type="file"
            multiple
            accept={TYPES_FICHIER_ACCEPTES}
            disabled={disabled}
            onChange={(e) => {
              onChange([...value, ...Array.from(e.target.files ?? [])]);
              // Vidé : la liste ci-dessous fait foi, et un fichier retiré peut être rechoisi.
              e.target.value = "";
            }}
            className={INPUT_CLASS}
          />
        </Field>
      )}
      {value.length > 0 && (
        <ul className="mt-2 divide-y divide-navy/10 rounded-lg border border-navy/10" aria-label="Fichiers à joindre">
          {value.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 py-1 pl-3 pr-1">
              <span className="min-w-0 break-all text-sm text-navy">
                {f.name} <span className="whitespace-nowrap text-xs text-navy/60">{formatTaille(f.size)}</span>
              </span>
              <button
                type="button"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
                disabled={disabled}
                aria-label={`Retirer ${f.name}`}
                className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg text-navy hover:bg-navy/10 sm:h-9 sm:w-9"
              >
                <X size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
