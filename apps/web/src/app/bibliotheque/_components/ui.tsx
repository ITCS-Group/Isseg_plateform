import Link from "next/link";
import type { ReactNode } from "react";

/** Classes partagées des champs de formulaire de l'espace Bibliothèque. */
export const INPUT_CLASS =
  "mt-1 w-full rounded-lg border border-navy/20 bg-white px-3 py-2 text-sm text-navy placeholder:text-navy/40 focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy disabled:bg-page";

export const PRIMARY_BUTTON_CLASS =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy/90 disabled:opacity-40";

export const SECONDARY_BUTTON_CLASS =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-navy/20 bg-white px-4 py-2 text-sm font-medium text-navy hover:bg-page disabled:opacity-40";

export const DANGER_BUTTON_CLASS =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-status-red/40 bg-white px-4 py-2 text-sm font-medium text-status-red hover:bg-status-red/5 disabled:opacity-40";

interface FieldProps {
  label: string;
  htmlFor: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  /** Occupe toute la largeur de la grille, quel que soit son nombre de colonnes. */
  wide?: boolean;
}

export function Field({ label, htmlFor, hint, required, children, wide }: FieldProps) {
  return (
    <div className={`min-w-0 ${wide ? "col-span-full" : ""}`}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-navy">
        {label}
        {required && <span className="text-status-red"> *</span>}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-navy/50">{hint}</p>}
    </div>
  );
}

export function StatusBadge({ label, className }: { label: string; className: string }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>
      {label}
    </span>
  );
}

export function LinkButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={PRIMARY_BUTTON_CLASS}>
      {children}
    </Link>
  );
}

/** Paire libellé / valeur d'une fiche détail. */
export function DetailItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-navy/50">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-navy">{children}</dd>
    </div>
  );
}

export function SuccessMessage({ children }: { children: ReactNode }) {
  return (
    <div className="mt-4 rounded-2xl border border-status-green/30 bg-status-green/5 p-4 text-sm text-status-green" role="status">
      {children}
    </div>
  );
}
