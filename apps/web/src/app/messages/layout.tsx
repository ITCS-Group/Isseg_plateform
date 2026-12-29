"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Inbox, PenSquare, Send } from "lucide-react";
import { AppHeader, AppSidebar, type AppSidebarItem } from "@isseg/ui";
import { AutresEspaces } from "@/components/AutresEspaces";
import { HeaderNotifications } from "@/components/HeaderNotifications";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import { surMessagesLus } from "@/lib/messagesLus";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { API_MESSAGES, PAGE_ECRIRE, PAGE_ENVOYES, PAGE_MESSAGES, ROLES_ESPACE_MESSAGES } from "./_lib/messages";

const NAV_ENTRIES: (AppSidebarItem & { href: string })[] = [
  { key: "recus", label: "Reçus", icon: Inbox, href: PAGE_MESSAGES },
  { key: "envoyes", label: "Envoyés", icon: Send, href: PAGE_ENVOYES },
  { key: "nouveau", label: "Écrire", icon: PenSquare, href: PAGE_ECRIRE },
];

/**
 * Shell de l'espace Messages : garde d'accès exécutée une seule fois ici, les
 * pages filles lisent la session via useAuthStore. Tiroir mobile câblé
 * (cf. .claude/agent-responsive-design.md, règle 4).
 */
export default function MessagesLayout({ children }: { children: ReactNode }) {
  const { user, status, allowed, logout } = useRoleGuard(ROLES_ESPACE_MESSAGES);
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { accessToken } = useAuthStore();
  // Simple repère : un échec n'affiche pas de nombre, sans gêner la lecture.
  const { data: nonLus, reload } = useResource<{ count: number }>(
    `${API_MESSAGES}/non-lus/compte`,
    accessToken,
    allowed,
  );
  // Relu à chaque changement de page, et dès que des messages sont lus.
  const pageLue = useRef(pathname);
  useEffect(() => {
    if (pageLue.current === pathname) return;
    pageLue.current = pathname;
    void reload();
  }, [pathname, reload]);
  useEffect(() => surMessagesLus(() => void reload()), [reload]);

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
            La messagerie est réservée au personnel. Si vous pensez qu&rsquo;il s&rsquo;agit d&rsquo;une erreur,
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

  return (
    <div className="flex min-h-screen">
      <AppSidebar
        banner="Messages"
        items={NAV_ENTRIES.map((e) => (e.key === "recus" ? { ...e, badge: nonLus?.count } : e))}
        activeKey={NAV_ENTRIES.find((e) => e.href === pathname)?.key ?? "recus"}
        onSelect={(key) => {
          const entry = NAV_ENTRIES.find((e) => e.key === key);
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
