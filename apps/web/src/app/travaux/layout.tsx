"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FileCheck, HardHat, Megaphone } from "lucide-react";
import { AppHeader, AppSidebar, type AppSidebarItem } from "@isseg/ui";
import { AutresEspaces } from "@/components/AutresEspaces";
import { HeaderNotifications } from "@/components/HeaderNotifications";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { litTravaux, PAGE_DEVIS, PAGE_TRAVAUX, ROLES_ESPACE_TRAVAUX, valideDevis } from "./_lib/travaux";

type Entree = AppSidebarItem & { href: string };

const SIGNALER: Entree = { key: "nouveau", label: "Signaler", icon: Megaphone, href: `${PAGE_TRAVAUX}/nouveau` };
const DEVIS: Entree = { key: "devis", label: "Devis à valider", icon: FileCheck, href: PAGE_DEVIS };

/** Menu selon ce que l'API montre au compte : toutes les demandes, ou ses signalements. */
const entrees = (roles: readonly string[]): Entree[] => [
  {
    key: "demandes",
    label: litTravaux(roles) ? "Demandes de travaux" : "Mes signalements",
    icon: HardHat,
    href: PAGE_TRAVAUX,
  },
  ...(valideDevis(roles) ? [DEVIS] : []),
  SIGNALER,
];

/**
 * Shell de l'espace Travaux : garde d'accès exécutée une seule fois ici, les
 * pages filles lisent la session via useAuthStore. Tiroir mobile câblé
 * (cf. .claude/agent-responsive-design.md, règle 4).
 */
export default function TravauxLayout({ children }: { children: ReactNode }) {
  const { user, status, allowed, logout } = useRoleGuard(ROLES_ESPACE_TRAVAUX);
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
            L&rsquo;espace Travaux est réservé au personnel. Si vous pensez qu&rsquo;il s&rsquo;agit d&rsquo;une erreur,
            contactez l&rsquo;administrateur de la plateforme.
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
        banner="Travaux"
        items={menu}
        activeKey={menu.find((e) => e.href !== PAGE_TRAVAUX && pathname.startsWith(e.href))?.key ?? "demandes"}
        onSelect={(key) => {
          const entry = menu.find((e) => e.key === key);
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
