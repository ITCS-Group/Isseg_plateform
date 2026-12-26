"use client";

import { Menu, Search } from "lucide-react";
import { ProfileMenu } from "@isseg/ui";
import { HeaderNotifications } from "@/components/HeaderNotifications";

interface AdminHeaderProps {
  userName: string;
  userRole: string;
  onLogout: () => void;
  /** Ouvre le menu, replié sous md. */
  onMenuClick: () => void;
}

export function AdminHeader({ userName, userRole, onLogout, onMenuClick }: AdminHeaderProps) {
  return (
    // Fixe au défilement ; z-30 : au-dessus des onglets fixes (z-20), sous le tiroir mobile (z-40).
    <header className="sticky top-0 z-30 flex h-16 flex-shrink-0 items-center justify-between border-b border-navy/10 bg-white px-4 md:px-6">
      <button
        type="button"
        onClick={onMenuClick}
        aria-label="Ouvrir le menu"
        className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-navy hover:bg-page md:hidden"
      >
        <Menu size={20} strokeWidth={1.75} />
      </button>
      <div className="hidden items-center gap-2 rounded-lg bg-page px-3 py-2 text-sm text-navy/50 md:flex">
        <Search size={16} strokeWidth={1.75} />
        <span>Rechercher un étudiant, un cours…</span>
      </div>

      <div className="flex min-w-0 items-center gap-2">
        <HeaderNotifications />

        <div className="mx-2 h-6 w-px bg-navy/10" />

        <ProfileMenu userName={userName} userRole={userRole} onLogout={onLogout} tone="gold" />
      </div>
    </header>
  );
}
