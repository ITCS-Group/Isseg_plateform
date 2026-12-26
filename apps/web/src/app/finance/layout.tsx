"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Banknote, Coins, Landmark, LayoutDashboard, ListChecks, Receipt } from "lucide-react";
import { AppHeader, AppSidebar, type AppSidebarItem } from "@isseg/ui";
import { AutresEspaces } from "@/components/AutresEspaces";
import { HeaderNotifications } from "@/components/HeaderNotifications";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { PAGE_ENGAGEMENTS, ROLES_ESPACE_FINANCE } from "./_lib/engagements";
import { PAGE_LIQUIDATIONS, ROLES_LIQUIDATIONS } from "./_lib/liquidations";
import { PAGE_RECETTES } from "./_lib/recettes";
import { PAGE_SUBVENTIONS } from "./_lib/subventions";
import { PAGE_TYPES_DEPENSE } from "./_lib/types-depense";

/** `roles` : entrée réservée, quand l'API refuse la liste aux autres rôles de l'espace. */
const NAV_ENTRIES: (AppSidebarItem & { href: string; roles?: string[] })[] = [
  { key: "dashboard", label: "Tableau de bord", icon: LayoutDashboard, href: "/finance" },
  { key: "engagements", label: "Engagements de dépense", icon: Receipt, href: PAGE_ENGAGEMENTS },
  {
    key: "liquidations",
    label: "Liquidations et mandats",
    icon: Banknote,
    href: PAGE_LIQUIDATIONS,
    roles: ROLES_LIQUIDATIONS,
  },
  { key: "recettes", label: "Ordres de recettes", icon: Coins, href: PAGE_RECETTES },
  { key: "subventions", label: "Subventions de l'État", icon: Landmark, href: PAGE_SUBVENTIONS },
  { key: "types", label: "Types de dépense", icon: ListChecks, href: PAGE_TYPES_DEPENSE },
];

function activeKeyFor(pathname: string): string {
  const match = NAV_ENTRIES.filter((e) => e.key !== "dashboard").find(
    (e) => pathname === e.href || pathname.startsWith(`${e.href}/`),
  );
  return match?.key ?? "dashboard";
}

/**
 * Shell de l'espace Finance : garde d'accès exécutée une seule fois ici, les
 * pages filles lisent la session via useAuthStore. Tiroir mobile câblé
 * (cf. .claude/agent-responsive-design.md, règle 4).
 */
export default function FinanceLayout({ children }: { children: ReactNode }) {
  const { user, status, allowed, logout } = useRoleGuard(ROLES_ESPACE_FINANCE);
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
            Votre compte n&rsquo;a pas accès à l&rsquo;espace Finance. Si vous pensez qu&rsquo;il s&rsquo;agit
            d&rsquo;une erreur, contactez l&rsquo;administrateur de la plateforme.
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

  return (
    <div className="flex min-h-screen">
      <AppSidebar
        banner="Espace Finance"
        items={NAV_ENTRIES.filter((e) => !e.roles || e.roles.some((r) => user.roles.includes(r)))}
        activeKey={activeKeyFor(pathname)}
        onSelect={(key) => {
          const entry = NAV_ENTRIES.find((e) => e.key === key);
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
