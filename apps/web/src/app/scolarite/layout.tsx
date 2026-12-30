"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Award,
  BarChart3,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  FileCheck2,
  FileInput,
  FileText,
  Flag,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  UserCheck,
  UserMinus,
  ShieldCheck,
} from "lucide-react";
import { AppHeader, AppSidebar, type AppSidebarItem } from "@isseg/ui";
import {
  PAGE_AUTHENTIFICATIONS_SCOLARITE,
  ROLES_AUTHENTIFICATION,
} from "@/components/authentifications/authentifications";
import { AutresEspaces } from "@/components/AutresEspaces";
import { PAGE_INSTALLATIONS_SCOLARITE } from "@/components/installations/installations";
import { PAGE_EMPLOIS_SCOLARITE } from "@/components/emploi-du-temps/emploi-du-temps";
import { HeaderNotifications } from "@/components/HeaderNotifications";
import { PAGE_ABANDONS_SCOLARITE } from "@/components/reprises/reprises";
import { PAGE_RESULTATS_SCOLARITE, ROLES_RESULTATS_SCOLARITE } from "@/components/resultats-annuels/resultats";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { PAGE_DEPOTS_SCOLARITE, ROLES_DEPOT_SCOLARITE } from "@/app/pedagogie/_lib/depots";
import { ROLES_DIPLOMES } from "./_lib/diplomes";
import { ROLES_DEMANDES_DOCUMENTS, ROLES_RELEVES } from "./_lib/documents";
import { PAGE_IMPORTS } from "./_lib/imports";
import { ROLES_ESPACE_SCOLARITE } from "./_lib/inscriptions";
import { PAGE_PIECES_REQUISES } from "./_lib/pieces-requises";

/** `roles` : entrée réservée, quand l'API refuse la liste aux autres rôles de l'espace. */
const NAV_ENTRIES: (AppSidebarItem & { href: string; roles?: string[] })[] = [
  { key: "dashboard", label: "Tableau de bord", icon: LayoutDashboard, href: "/scolarite" },
  { key: "dossiers", label: "Inscriptions", icon: ClipboardList, href: "/scolarite/dossiers" },
  { key: "pieces", label: "Pièces à fournir", icon: ListChecks, href: PAGE_PIECES_REQUISES },
  { key: "imports", label: "Imports Parcoursup", icon: FileInput, href: PAGE_IMPORTS },
  { key: "installations", label: "Installation en section", icon: UserCheck, href: PAGE_INSTALLATIONS_SCOLARITE },
  { key: "emplois", label: "Emplois du temps", icon: CalendarClock, href: PAGE_EMPLOIS_SCOLARITE },
  {
    key: "documents",
    label: "Documents officiels",
    icon: Award,
    href: "/scolarite/documents",
    roles: ROLES_DEMANDES_DOCUMENTS,
  },
  {
    key: "releves",
    label: "Relevés de notes",
    icon: FileText,
    href: "/scolarite/releves",
    roles: ROLES_RELEVES,
  },
  {
    key: "diplomes",
    label: "Diplômes",
    icon: GraduationCap,
    href: "/scolarite/diplomes",
    roles: ROLES_DIPLOMES,
  },
  {
    key: "authentifications",
    label: "Authentifications",
    icon: ShieldCheck,
    href: PAGE_AUTHENTIFICATIONS_SCOLARITE,
    roles: ROLES_AUTHENTIFICATION,
  },
  {
    key: "notes",
    label: "Notes publiées",
    icon: FileCheck2,
    href: PAGE_DEPOTS_SCOLARITE,
    roles: ROLES_DEPOT_SCOLARITE,
  },
  {
    key: "resultats",
    label: "Résultats annuels",
    icon: BarChart3,
    href: PAGE_RESULTATS_SCOLARITE,
    roles: ROLES_RESULTATS_SCOLARITE,
  },
  { key: "signalements", label: "Signalements", icon: Flag, href: "/scolarite/signalements" },
  { key: "conges", label: "Congés", icon: CalendarDays, href: "/scolarite/conges" },
  { key: "abandons", label: "Abandons et reprises", icon: UserMinus, href: PAGE_ABANDONS_SCOLARITE },
];

function activeKeyFor(pathname: string): string {
  const match = NAV_ENTRIES.filter((e) => e.key !== "dashboard").find(
    (e) => pathname === e.href || pathname.startsWith(`${e.href}/`),
  );
  return match?.key ?? "dashboard";
}

/**
 * Shell de l'espace Scolarité : garde d'accès exécutée une seule fois ici, les
 * pages filles lisent la session via useAuthStore. Tiroir mobile câblé
 * (cf. .claude/agent-responsive-design.md, règle 4).
 */
export default function ScolariteLayout({ children }: { children: ReactNode }) {
  const { user, status, allowed, logout } = useRoleGuard(ROLES_ESPACE_SCOLARITE);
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
            Votre compte n&rsquo;a pas accès à l&rsquo;espace Scolarité. Si vous pensez qu&rsquo;il s&rsquo;agit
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
  const entries = NAV_ENTRIES.filter((e) => !e.roles || e.roles.some((r) => user.roles.includes(r)));

  return (
    <div className="flex min-h-screen">
      <AppSidebar
        banner="Espace Scolarité"
        items={entries}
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
