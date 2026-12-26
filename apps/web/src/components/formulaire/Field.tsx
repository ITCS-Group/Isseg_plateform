"use client";

import { Children, cloneElement, isValidElement, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { useErreurChamp } from "./Formulaire";

interface FieldProps {
  label: string;
  htmlFor: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  /** Occupe toute la largeur de la grille, quel que soit son nombre de colonnes. */
  wide?: boolean;
}

/** Étiquette, champ, aide et message d'erreur (cf. `Formulaire`), reliés pour les lecteurs d'écran. */
export function Field({ label, htmlFor, hint, required, children, wide }: FieldProps) {
  const erreur = useErreurChamp(htmlFor);
  const aideId = `${htmlFor}-aide`;
  const erreurId = `${htmlFor}-erreur`;

  /** Donne les attributs d'erreur et d'aide au champ `id={htmlFor}`, même placé dans un `<div>`. */
  function relier(contenu: ReactNode): ReactNode {
    return Children.map(contenu, (enfant) => {
      if (!isValidElement<Record<string, unknown>>(enfant) || typeof enfant.type !== "string") return enfant;
      const { props } = enfant;
      if (props.id === htmlFor) {
        const decrit = [props["aria-describedby"], erreur && erreurId, hint && aideId].filter(Boolean);
        return cloneElement(enfant, {
          "aria-describedby": decrit.join(" ") || undefined,
          "aria-invalid": erreur ? true : props["aria-invalid"],
        });
      }
      return enfant.type === "div" ? cloneElement(enfant, {}, relier(props.children as ReactNode)) : enfant;
    });
  }

  return (
    <div className={`min-w-0 ${wide ? "col-span-full" : ""}`}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-navy">
        {label}
        {required && <span className="text-status-red"> *</span>}
      </label>
      {relier(children)}
      {erreur && (
        <p id={erreurId} className="mt-1 flex items-start gap-1 text-xs font-medium text-status-red">
          <AlertCircle size={14} className="mt-px flex-shrink-0" aria-hidden="true" />
          {erreur}
        </p>
      )}
      {hint && (
        <p id={aideId} className="mt-1 text-xs text-navy/60">
          {hint}
        </p>
      )}
    </div>
  );
}
