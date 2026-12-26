"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, LogOut } from "lucide-react";

export interface ProfileMenuProps {
  userName: string;
  userRole: string;
  onLogout: () => void;
  /** Couleur de la pastille : bleue dans les espaces, dorée dans l'administration. */
  tone?: "navy" | "gold";
}

/**
 * Compte connecté, dans l'en-tête : un clic ouvre le nom complet, les rôles et
 * « Se déconnecter ». Fermeture par Échap (le focus revient sur le bouton), par
 * clic extérieur ou quand le focus quitte le menu.
 */
export function ProfileMenu({ userName, userRole, onLogout, tone = "navy" }: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const initials = userName
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    function handleOutside(event: Event) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("focusin", handleOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("focusin", handleOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Mon compte, ${userName}`}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={`flex max-w-full items-center gap-2.5 rounded-xl p-1 text-left transition-colors hover:bg-page focus-visible:outline focus-visible:outline-2 focus-visible:outline-navy ${
          open ? "bg-page" : ""
        }`}
      >
        <span
          className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
            tone === "gold" ? "bg-gold text-navy" : "bg-navy text-white"
          }`}
        >
          {initials}
        </span>
        <span className="hidden min-w-0 max-w-[14rem] md:block">
          <span className="block truncate text-sm font-medium leading-tight text-navy">{userName}</span>
          <span className="block truncate text-xs leading-tight text-navy/50">{userRole}</span>
        </span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={`hidden flex-shrink-0 text-navy/50 transition-transform md:block ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          id={panelId}
          className="absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-navy/10 bg-white p-2 shadow-lg"
        >
          <div className="border-b border-navy/10 px-3 pb-3 pt-2">
            <p className="break-words text-sm font-medium text-navy">{userName}</p>
            <p className="mt-0.5 break-words text-xs text-navy/60">{userRole}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
            className="mt-2 flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-status-red transition-colors hover:bg-status-red/5"
          >
            <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
            Se déconnecter
          </button>
        </div>
      )}
    </div>
  );
}
