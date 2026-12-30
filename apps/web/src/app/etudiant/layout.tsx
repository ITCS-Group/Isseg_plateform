"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Award,
  BookMarked,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  FileText,
  Flag,
  GraduationCap,
  LayoutDashboard,
  MessageSquare,
  PenLine,
  RotateCcw,
  ScrollText,
} from "lucide-react";
import { AppHeader, AppSidebar, type AppSidebarItem } from "@isseg/ui";
import { AutresEspaces } from "@/components/AutresEspaces";
import { HeaderNotifications } from "@/components/HeaderNotifications";
import { PAGE_ABANDONS_ETUDIANT } from "@/components/reprises/reprises";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { ROLES_ESPACE_ETUDIANT } from "./_lib/notes";

const NAV_ENTRIES: (AppSidebarItem & { href: string })[] = [
  { key: "dashboard", label: "Accueil", icon: LayoutDashboard, href: "/etudiant" },
  { key: "cours", label: "Mes cours", icon: BookMarked, href: "/etudiant/cours" },
  { key: "emploi", label: "Emploi du temps", icon: CalendarClock, href: "/etudiant/emploi-du-temps" },
  { key: "presentations", label: "Notes à vérifier", icon: ClipboardCheck, href: "/etudiant/presentations-notes" },
  { key: "resultats", label: "Notes publiées", icon: FileText, href: "/etudiant/resultats" },
  { key: "annuels", label: "Résultats de l'année", icon: GraduationCap, href: "/etudiant/resultats-annuels" },
  { key: "memoire", label: "Mémoire", icon: PenLine, href: "/etudiant/memoire" },
  { key: "reclamations", label: "Réclamations", icon: MessageSquare, href: "/etudiant/reclamations" },
  { key: "releves", label: "Relevés de notes", icon: ScrollText, href: "/etudiant/releves" },
  { key: "conges", label: "Congés", icon: CalendarDays, href: "/etudiant/conges" },
  { key: "abandons", label: "Reprise de cours", icon: RotateCcw, href: PAGE_ABANDONS_ETUDIANT },
  { key: "documents", label: "Documents officiels", icon: Award, href: "/etudiant/documents" },
  { key: "signalements", label: "Signalements", icon: Flag, href: "/etudiant/signalements" },
];

function activeKeyFor(pathname: string): string {
  // Un diplôme s'ouvre depuis la page « Documents officiels ».
  if (pathname.startsWith("/etudiant/diplomes/")) return "documents";
  const match = NAV_ENTRIES.filter((e) => e.key !== "dashboard").find(
    (e) => pathname === e.href || pathname.startsWith(`${e.href}/`),
  );
  return match?.key ?? "dashboard";
}

/**
 * Shell de l'espace Étudiant : garde d'accès exécutée une seule fois ici, les
 * pages filles lisent la session via useAuthStore. Tiroir mobile câblé
 * (cf. .claude/agent-responsive-design.md, règle 4).
 */
export default function EtudiantLayout({ children }: { children: ReactNode }) {
  const { user, status, allowed, logout } = useRoleGuard(ROLES_ESPACE_ETUDIANT);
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
            Cet espace est réservé aux étudiants. Si vous pensez qu&rsquo;il s&rsquo;agit d&rsquo;une erreur,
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

  return (
    <div className="flex min-h-screen">
      <AppSidebar
        banner="Espace Étudiant"
        items={NAV_ENTRIES}
        activeKey={activeKeyFor(pathname)}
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
          userRole="Étudiant"
          onLogout={logout}
          onMenuClick={() => setMobileNavOpen(true)}
          notifications={<HeaderNotifications />}
        />
        <main className="min-w-0 flex-1 overflow-y-auto bg-page p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
