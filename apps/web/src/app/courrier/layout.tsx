"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookOpenCheck, FileText, PenLine, RotateCcw } from "lucide-react";
import { AppHeader, AppSidebar, type AppSidebarItem } from "@isseg/ui";
import { AutresEspaces } from "@/components/AutresEspaces";
import { HeaderNotifications } from "@/components/HeaderNotifications";
import { PAGE_REPRISES_COURRIER } from "@/components/reprises/reprises";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { PAGE_COURRIER, ROLES_ESPACE_COURRIER } from "./_lib/courriers";
import { PAGE_MODELES, PAGE_PROJETS } from "./_lib/projets-actes";

const NAV_ENTRIES: (AppSidebarItem & { href: string })[] = [
  { key: "registres", label: "Registres du courrier", icon: BookOpenCheck, href: PAGE_COURRIER },
  { key: "projets", label: "Projets d'actes", icon: PenLine, href: PAGE_PROJETS },
  { key: "modeles", label: "Modèles d'actes", icon: FileText, href: PAGE_MODELES },
  { key: "reprises", label: "Reprises de cours", icon: RotateCcw, href: PAGE_REPRISES_COURRIER },
];

function activeKeyFor(pathname: string): string {
  const match = NAV_ENTRIES.filter((e) => e.key !== "registres").find(
    (e) => pathname === e.href || pathname.startsWith(`${e.href}/`),
  );
  return match?.key ?? "registres";
}

/**
 * Shell de l'espace Courrier : garde d'accès exécutée une seule fois ici, les
 * pages filles lisent la session via useAuthStore. Tiroir mobile câblé
 * (cf. .claude/agent-responsive-design.md, règle 4).
 */
export default function CourrierLayout({ children }: { children: ReactNode }) {
  const { user, status, allowed, logout } = useRoleGuard(ROLES_ESPACE_COURRIER);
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
            Votre compte n&rsquo;a pas accès à l&rsquo;espace Courrier. Si vous pensez qu&rsquo;il s&rsquo;agit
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
        banner="Espace Courrier"
        items={NAV_ENTRIES}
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
