"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  BookOpenCheck,
  Calculator,
  CalendarClock,
  ClipboardCheck,
  FileCheck2,
  FileEdit,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  MessageSquareWarning,
  Network,
  RotateCcw,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { AppHeader, AppSidebar, type AppSidebarItem } from "@isseg/ui";
import { AutresEspaces } from "@/components/AutresEspaces";
import { PAGE_COURS, ROLES_COURS } from "@/components/cours/cours";
import { PAGE_EMPLOIS_PEDAGOGIE, ROLES_LECTURE_EMPLOI } from "@/components/emploi-du-temps/emploi-du-temps";
import { PAGE_INSTALLATIONS_PEDAGOGIE } from "@/components/installations/installations";
import { HeaderNotifications } from "@/components/HeaderNotifications";
import { PAGE_REPRISES_PEDAGOGIE, ROLES_REPRISES_PEDAGOGIE } from "@/components/reprises/reprises";
import { PAGE_RESULTATS_PEDAGOGIE, ROLES_RESULTATS_PEDAGOGIE } from "@/components/resultats-annuels/resultats";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { ROLES_ESPACE_PEDAGOGIE, ROLES_SIGNATURE_DEPARTEMENT } from "./_lib/diplomes";
import { PAGE_ADMISSIONS, ROLES_LECTURE_ADMISSION } from "./_lib/admission-master";
import { adresseDeLaCorrection, PAGE_CORRECTIONS, ROLES_DECISION_CORRECTION } from "./_lib/corrections";
import { adresseDuLot, PAGE_DEPOTS_DEPARTEMENT, ROLES_DEPOT_DEPARTEMENT } from "./_lib/depots";
import { PAGE_LOTS, ROLES_VALIDATION_NOTES } from "./_lib/lots-notes";
import { PAGE_MEMOIRES, ROLES_LECTURE_MEMOIRES } from "./_lib/memoires";
import { PAGE_RECLAMATIONS, ROLES_RECLAMATIONS } from "./_lib/reclamations";
import { PAGE_SECTIONS, ROLES_SECTIONS } from "./_lib/sections";
import { PAGE_MAQUETTES, PAGE_REGLES, ROLES_REGLES } from "./_lib/regles-calcul";

/** `roles` : entrée réservée, quand l'API refuse la liste aux autres rôles de l'espace. */
const NAV_ENTRIES: (AppSidebarItem & { href: string; roles?: string[] })[] = [
  { key: "dashboard", label: "Tableau de bord", icon: LayoutDashboard, href: "/pedagogie" },
  {
    key: "lots",
    label: "Validation des notes",
    icon: ClipboardCheck,
    href: PAGE_LOTS,
    roles: ROLES_VALIDATION_NOTES,
  },
  {
    key: "depots",
    label: "Notes publiées",
    icon: FileCheck2,
    href: PAGE_DEPOTS_DEPARTEMENT,
    roles: ROLES_DEPOT_DEPARTEMENT,
  },
  {
    key: "reclamations",
    label: "Réclamations",
    icon: MessageSquareWarning,
    href: PAGE_RECLAMATIONS,
    roles: ROLES_RECLAMATIONS,
  },
  {
    key: "corrections",
    label: "Corrections",
    icon: FileEdit,
    href: PAGE_CORRECTIONS,
    roles: ROLES_DECISION_CORRECTION,
  },
  { key: "installations", label: "Installation en section", icon: UserCheck, href: PAGE_INSTALLATIONS_PEDAGOGIE },
  { key: "cours", label: "Cours", icon: BookOpen, href: PAGE_COURS, roles: ROLES_COURS },
  {
    key: "emplois-du-temps",
    label: "Emplois du temps",
    icon: CalendarClock,
    href: PAGE_EMPLOIS_PEDAGOGIE,
    roles: ROLES_LECTURE_EMPLOI,
  },
  {
    key: "regles",
    label: "Règles de calcul",
    icon: Calculator,
    href: PAGE_REGLES,
    roles: ROLES_REGLES,
  },
  {
    key: "maquettes",
    label: "Maquettes des cours",
    icon: ListChecks,
    href: PAGE_MAQUETTES,
    roles: ROLES_REGLES,
  },
  {
    key: "resultats",
    label: "Résultats annuels",
    icon: BarChart3,
    href: PAGE_RESULTATS_PEDAGOGIE,
    roles: ROLES_RESULTATS_PEDAGOGIE,
  },
  {
    key: "memoires",
    label: "Mémoires",
    icon: BookOpenCheck,
    href: PAGE_MEMOIRES,
    roles: ROLES_LECTURE_MEMOIRES,
  },
  {
    key: "admissions-master",
    label: "Admission en master",
    icon: UserPlus,
    href: PAGE_ADMISSIONS,
    roles: ROLES_LECTURE_ADMISSION,
  },
  {
    key: "reprises",
    label: "Reprises de cours",
    icon: RotateCcw,
    href: PAGE_REPRISES_PEDAGOGIE,
    roles: ROLES_REPRISES_PEDAGOGIE,
  },
  {
    key: "diplomes",
    label: "Diplômes",
    icon: GraduationCap,
    href: "/pedagogie/diplomes",
    roles: ROLES_SIGNATURE_DEPARTEMENT,
  },
  {
    key: "sections",
    label: "Sections",
    icon: Network,
    href: PAGE_SECTIONS,
    roles: ROLES_SECTIONS,
  },
];

function activeKeyFor(pathname: string): string {
  const match = NAV_ENTRIES.filter((e) => e.key !== "dashboard").find(
    (e) => pathname === e.href || pathname.startsWith(`${e.href}/`),
  );
  return match?.key ?? "dashboard";
}

/**
 * Shell de l'espace Pédagogie : garde d'accès exécutée une seule fois ici, les
 * pages filles lisent la session via useAuthStore. Tiroir mobile câblé
 * (cf. .claude/agent-responsive-design.md, règle 4).
 */
export default function PedagogieLayout({ children }: { children: ReactNode }) {
  const { user, status, allowed, logout } = useRoleGuard(ROLES_ESPACE_PEDAGOGIE);
  const pathname = usePathname();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Les notifications des notes mènent toutes ici, y compris celles d'un autre espace.
  const adresse = user
    ? (adresseDuLot(pathname, user.roles) ?? adresseDeLaCorrection(pathname, user.roles))
    : null;
  useEffect(() => {
    if (adresse) router.replace(adresse);
  }, [adresse, router]);

  if (status !== "ready" || !user || adresse) {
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
            Votre compte n&rsquo;a pas accès à l&rsquo;espace Pédagogie. Si vous pensez qu&rsquo;il s&rsquo;agit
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
        banner="Espace Pédagogie"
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
