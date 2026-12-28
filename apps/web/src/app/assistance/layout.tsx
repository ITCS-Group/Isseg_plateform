"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { GraduationCap, Headphones, PlusCircle } from "lucide-react";
import { AppHeader, AppSidebar, type AppSidebarItem } from "@isseg/ui";
import { AutresEspaces } from "@/components/AutresEspaces";
import { HeaderNotifications } from "@/components/HeaderNotifications";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { PAGE_ASSISTANCE, ROLES_ESPACE_ASSISTANCE, voitCellesDesAutres } from "./_lib/assistance";

/** Menu selon ce que l'API montre au compte : ses requêtes, ou aussi celles qu'il traite. */
const entrees = (roles: readonly string[]): (AppSidebarItem & { href: string })[] => [
  {
    key: "requetes",
    label: voitCellesDesAutres(roles) ? "Requêtes" : "Mes requêtes",
    icon: Headphones,
    href: PAGE_ASSISTANCE,
  },
  { key: "nouveau", label: "Demander de l'aide", icon: PlusCircle, href: `${PAGE_ASSISTANCE}/nouveau` },
  { key: "formations", label: "Formations", icon: GraduationCap, href: `${PAGE_ASSISTANCE}/formations` },
];

/**
 * Shell de l'espace Assistance informatique : garde d'accès exécutée une seule fois ici, les
 * pages filles lisent la session via useAuthStore. Tiroir mobile câblé
 * (cf. .claude/agent-responsive-design.md, règle 4).
 */
export default function AssistanceLayout({ children }: { children: ReactNode }) {
  const { user, status, allowed, logout } = useRoleGuard(ROLES_ESPACE_ASSISTANCE);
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
            L&rsquo;assistance informatique est réservée au personnel. Si vous pensez qu&rsquo;il s&rsquo;agit d&rsquo;une
            erreur, contactez l&rsquo;administrateur de la plateforme.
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
  const menu = entrees(user.roles);

  return (
    <div className="flex min-h-screen">
      <AppSidebar
        banner="Assistance informatique"
        items={menu}
        activeKey={menu.find((e) => e.href !== PAGE_ASSISTANCE && pathname.startsWith(e.href))?.key ?? "requetes"}
        onSelect={(key) => {
          const entry = menu.find((e) => e.key === key);
          if (entry) router.push(entry.href);
        }}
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
