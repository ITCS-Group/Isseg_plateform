"use client";

import type { ReactNode } from "react";
import { Menu, Search } from "lucide-react";
import { ProfileMenu } from "./ProfileMenu";

export interface AppHeaderProps {
  userName: string;
  userRole: string;
  /** Action « Se déconnecter » du menu du profil. */
  onLogout: () => void;
  /** Affiche le bouton hamburger (masqué à md+) — fournir avec AppSidebar mobileOpen/onMobileClose. */
  onMenuClick?: () => void;
  /**
   * Emplacement facultatif affiché avant l'identité de l'utilisateur, prévu
   * pour le centre de notifications (`NotificationCenter`). Absent = rien
   * n'est rendu, pour ne pas changer les appelants existants.
   */
  notifications?: ReactNode;
}

export function AppHeader({ userName, userRole, onLogout, onMenuClick, notifications }: AppHeaderProps) {
  return (
    // Fixe au défilement ; z-30 : au-dessus de la page, sous le tiroir mobile (z-40).
    <header className="sticky top-0 z-30 flex h-16 flex-shrink-0 items-center justify-between gap-3 border-b border-navy/10 bg-white px-4 md:px-6">
      <div className="flex min-w-0 items-center gap-3">
        {onMenuClick && (
          <button
            type="button"
            onClick={onMenuClick}
            aria-label="Ouvrir le menu"
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-navy hover:bg-page md:hidden"
          >
            <Menu size={20} strokeWidth={1.75} />
          </button>
        )}
        <div className="hidden items-center gap-2 rounded-lg bg-page px-3 py-2 text-sm text-navy/50 md:flex">
          <Search size={16} strokeWidth={1.75} />
          <span>Rechercher…</span>
        </div>
      </div>

      <div className="flex min-w-0 items-center gap-3">
        {notifications}
        <ProfileMenu userName={userName} userRole={userRole} onLogout={onLogout} />
      </div>
    </header>
  );
}
