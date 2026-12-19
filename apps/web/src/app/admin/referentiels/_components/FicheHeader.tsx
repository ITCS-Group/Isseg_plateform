"use client";

import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";

interface FicheHeaderProps {
  title: string;
  subtitle?: string;
  /** Badges affichés sous le titre (ex. « Active »). */
  badges?: ReactNode;
  /** Actions supplémentaires (ex. « Activer »), avant « Modifier ». */
  actions?: ReactNode;
  editing: boolean;
  onEdit: () => void;
}

/** En-tête d'une fiche de référentiel : titre, badges et actions. */
export function FicheHeader({ title, subtitle, badges, actions, editing, onEdit }: FicheHeaderProps) {
  return (
    <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0">
        <h1 className="break-words text-xl font-semibold text-navy">{title}</h1>
        {subtitle && <p className="mt-1 break-words text-sm text-navy/60">{subtitle}</p>}
        {badges && <div className="mt-2 flex flex-wrap gap-2">{badges}</div>}
      </div>
      <div className="flex flex-shrink-0 flex-col gap-2 sm:flex-row">
        {actions}
        {!editing && (
          <button type="button" onClick={onEdit} className={SECONDARY_BUTTON_CLASS}>
            <Pencil size={16} strokeWidth={1.75} />
            Modifier
          </button>
        )}
      </div>
    </div>
  );
}
