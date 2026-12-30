"use client";

import type { ReactNode } from "react";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";

interface ConfirmPanelProps {
  id: string;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  pending: boolean;
  /** `danger` pour une suppression, `primary` pour une action non destructive (activation). */
  tone: "danger" | "primary";
  /** À préciser quand l'action est elle-même une annulation. */
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmation explicite en ligne (pas de fenêtre modale) : l'action
 * n'est déclenchée qu'après un second clic sur un bouton qui la nomme.
 */
export function ConfirmPanel({
  id,
  title,
  children,
  confirmLabel,
  pendingLabel,
  pending,
  tone,
  cancelLabel = "Annuler",
  onConfirm,
  onCancel,
}: ConfirmPanelProps) {
  const frame =
    tone === "danger" ? "border-status-red/30 bg-status-red/5" : "border-gold/40 bg-gold/5";

  return (
    <div className={`mt-4 rounded-2xl border p-4 ${frame}`} role="alertdialog" aria-labelledby={`${id}-title`}>
      <p id={`${id}-title`} className="break-words text-sm font-medium text-navy">
        {title}
      </p>
      {children && <div className="mt-1 text-sm text-navy/70">{children}</div>}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          className={tone === "danger" ? DANGER_BUTTON_CLASS : PRIMARY_BUTTON_CLASS}
        >
          {pending ? pendingLabel : confirmLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
