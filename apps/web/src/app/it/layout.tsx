"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, ClipboardList, GraduationCap, LayoutDashboard, Monitor, Ticket } from "lucide-react";
import { AppHeader, AppSidebar, type AppSidebarItem } from "@isseg/ui";
import { AutresEspaces } from "@/components/AutresEspaces";
import { HeaderNotifications } from "@/components/HeaderNotifications";
import { hasCapability } from "@/lib/support-it-permissions";
import { useProtectedRoute } from "@/lib/useProtectedRoute";

const NAV_ENTRIES: (AppSidebarItem & { href: string })[] = [
  { key: "dashboard", label: "Tableau de bord", icon: LayoutDashboard, href: "/it" },
  { key: "requetes", label: "Requêtes", icon: Ticket, href: "/it/requetes" },
  { key: "postes", label: "Postes", icon: Monitor, href: "/it/postes" },
  { key: "cours", label: "Cours", icon: GraduationCap, href: "/it/cours" },
  { key: "inscriptions", label: "Inscriptions", icon: ClipboardList, href: "/it/inscriptions" },
  { key: "synthese", label: "Synthèse mensuelle", icon: BarChart3, href: "/it/synthese" },
];

function activeKeyFor(pathname: string): string {
  const match = NAV_ENTRIES.find((e) => pathname === e.href || (e.href !== "/it" && pathname.startsWith(`${e.href}/`)));
  return match?.key ?? "";
}

/**
 * Shell partagé par /it et toutes ses sous-routes futures. Garde RBAC
 * exécutée une seule fois ici — les pages filles ne doivent pas appeler
 * useProtectedRoute elles-mêmes (même convention que admin/layout.tsx).
 */
export default function ItLayout({ children }: { children: ReactNode }) {
  const { user, status, logout } = useProtectedRoute("/it");
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  if (status !== "ready" || !user) {
    return <div className="flex min-h-screen items-center justify-center text-navy/50">Chargement…</div>;
  }

  // La synthèse a ses propres rôles côté API ; les autres pages sont ouvertes à tout l'espace.
  const entries = NAV_ENTRIES.filter((e) => e.key !== "synthese" || hasCapability(user.roles, "synthese", "view"));

  return (
    <div className="flex min-h-screen">
      <AppSidebar
        banner="Espace Informatique"
        items={entries.map(({ key, label, icon }) => ({ key, label, icon }))}
        activeKey={activeKeyFor(pathname)}
        onSelect={(key) => {
          const entry = entries.find((e) => e.key === key);
          if (entry) router.push(entry.href);
        }}
        onLogout={logout}
        footer={<AutresEspaces />}
        mobileOpen={mobileNavOpen}
        onMobileClose={() => setMobileNavOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          userName={`${user.prenom} ${user.nom}`}
          userRole={user.roles.join(", ")}
          onLogout={logout}
          onMenuClick={() => setMobileNavOpen(true)}
          notifications={<HeaderNotifications />}
        />
        <main className="min-w-0 flex-1 overflow-y-auto bg-page">{children}</main>
      </div>
    </div>
  );
}
