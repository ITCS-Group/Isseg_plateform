"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookMarked, BookOpen, FileText, LayoutDashboard, Repeat, Users } from "lucide-react";
import { AppHeader, AppSidebar, type AppSidebarItem } from "@isseg/ui";
import { AutresEspaces } from "@/components/AutresEspaces";
import { HeaderNotifications } from "@/components/HeaderNotifications";
import { useBibliothequeGuard } from "./_lib/useBibliothequeGuard";
import { hasBibliothequeCapability } from "./_lib/permissions";

interface NavEntry extends AppSidebarItem {
  href: string;
  visible: (roles: string[]) => boolean;
}

const NAV_ENTRIES: NavEntry[] = [
  { key: "dashboard", label: "Tableau de bord", icon: LayoutDashboard, href: "/bibliotheque", visible: () => true },
  {
    key: "ouvrages",
    label: "Catalogue",
    icon: BookOpen,
    href: "/bibliotheque/ouvrages",
    visible: (roles) => hasBibliothequeCapability(roles, "ouvrages", "view"),
  },
  {
    key: "emprunts",
    label: "Emprunts",
    icon: Repeat,
    href: "/bibliotheque/emprunts",
    visible: (roles) => hasBibliothequeCapability(roles, "emprunts", "view"),
  },
  {
    key: "abonnes",
    label: "Abonnés",
    icon: Users,
    href: "/bibliotheque/abonnes",
    visible: (roles) => hasBibliothequeCapability(roles, "abonnes", "manage"),
  },
  {
    key: "documents",
    label: "Mémoires et thèses",
    icon: FileText,
    href: "/bibliotheque/documents",
    visible: (roles) => hasBibliothequeCapability(roles, "documents", "view"),
  },
  // Catalogue ouvert par l'API à tout compte connecté.
  {
    key: "publications",
    label: "Publications de l'ISSEG",
    icon: BookMarked,
    href: "/bibliotheque/publications",
    visible: () => true,
  },
];

function activeKeyFor(pathname: string): string {
  const match = NAV_ENTRIES.filter((entry) => entry.key !== "dashboard").find(
    (entry) => pathname === entry.href || pathname.startsWith(`${entry.href}/`),
  );
  return match?.key ?? "dashboard";
}

/**
 * Shell partagé par /bibliotheque et toutes ses sous-routes. Garde d'accès
 * exécutée une seule fois ici (même convention que it/layout.tsx) — les
 * pages filles lisent la session via useAuthStore sans rappeler la garde.
 * Navigation : AppSidebar/AppHeader de @isseg/ui avec tiroir mobile câblé
 * (cf. .claude/agent-responsive-design.md, règle 4).
 */
export default function BibliothequeLayout({ children }: { children: ReactNode }) {
  const { user, status, allowed, logout } = useBibliothequeGuard();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  if (status !== "ready" || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-navy/50" role="status">
        Chargement…
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-page p-4">
        <div className="w-full max-w-md rounded-2xl border border-navy/10 bg-white p-6 text-center">
          <h1 className="text-lg font-semibold text-navy">Accès non autorisé</h1>
          <p className="mt-2 text-sm text-navy/60">
            Votre compte n&rsquo;a pas accès à l&rsquo;espace Bibliothèque. Si vous pensez qu&rsquo;il
            s&rsquo;agit d&rsquo;une erreur, contactez l&rsquo;administrateur de la plateforme.
          </p>
          <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
            <Link href="/login" className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white">
              Retour à la connexion
            </Link>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg border border-navy/20 px-4 py-2 text-sm font-medium text-navy"
            >
              Se déconnecter
            </button>
          </div>
        </div>
      </div>
    );
  }

  const userName = `${user.prenom} ${user.nom}`;
  const userRole = user.roles.join(", ");
  const entries = NAV_ENTRIES.filter((entry) => entry.visible(user.roles));
  const items: AppSidebarItem[] = entries.map(({ key, label, icon }) => ({ key, label, icon }));

  return (
    <div className="flex min-h-screen">
      <AppSidebar
        banner="Espace Bibliothèque"
        items={items}
        activeKey={activeKeyFor(pathname)}
        onSelect={(key) => {
          const entry = entries.find((e) => e.key === key);
          if (entry) router.push(entry.href);
        }}
        userName={userName}
        userRole={userRole}
        onLogout={logout}
        footer={<AutresEspaces />}
        mobileOpen={mobileNavOpen}
        onMobileClose={() => setMobileNavOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          userName={userName}
          userRole={userRole}
          onLogout={logout}
          onMenuClick={() => setMobileNavOpen(true)}
          notifications={<HeaderNotifications />}
        />
        <main className="min-w-0 flex-1 overflow-y-auto bg-page p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
