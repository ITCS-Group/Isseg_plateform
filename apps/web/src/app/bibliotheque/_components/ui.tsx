import Link from "next/link";
import type { ReactNode } from "react";

export { Field } from "@/components/formulaire/Field";

/**
 * Classes partagées des champs et des boutons de formulaire. Sur téléphone, le
 * texte fait 16 px (en dessous, Safari agrandit la page à chaque saisie) et la
 * hauteur 44 px, pour le doigt.
 */
export const INPUT_CLASS =
  "mt-1 min-h-[2.75rem] w-full rounded-lg border border-navy/20 bg-white px-3 py-2 text-base text-navy transition-colors placeholder:text-navy/40 hover:border-navy/40 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/20 disabled:cursor-not-allowed disabled:bg-page disabled:text-navy/60 disabled:hover:border-navy/20 aria-[invalid=true]:border-status-red aria-[invalid=true]:focus:ring-status-red/20 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-navy/10 file:px-3 file:py-1 file:text-sm file:font-medium file:text-navy sm:min-h-[2.5rem] sm:text-sm";

export const PRIMARY_BUTTON_CLASS =
  "inline-flex min-h-[2.75rem] items-center justify-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[2.5rem]";

export const SECONDARY_BUTTON_CLASS =
  "inline-flex min-h-[2.75rem] items-center justify-center gap-2 rounded-lg border border-navy/20 bg-white px-4 py-2 text-sm font-medium text-navy hover:bg-page focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[2.5rem]";

export const DANGER_BUTTON_CLASS =
  "inline-flex min-h-[2.75rem] items-center justify-center gap-2 rounded-lg border border-status-red/40 bg-white px-4 py-2 text-sm font-medium text-status-red hover:bg-status-red/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[2.5rem]";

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
