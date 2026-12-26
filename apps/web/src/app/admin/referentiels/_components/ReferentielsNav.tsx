"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { BookOpen, Building2, CalendarRange, DoorOpen, GraduationCap, Layers, Network } from "lucide-react";
import { PAGE_COURS_ADMIN } from "@/components/cours/cours";
import { REFERENTIELS_ROUTES } from "../_lib/referentiels";

interface NavTab {
  href: string;
  label: string;
  icon: LucideIcon;
}

const TABS: NavTab[] = [
  { href: REFERENTIELS_ROUTES.departements, label: "Départements", icon: Building2 },
  { href: REFERENTIELS_ROUTES.sections, label: "Sections", icon: Network },
  { href: REFERENTIELS_ROUTES.filieres, label: "Filières", icon: GraduationCap },
  { href: REFERENTIELS_ROUTES.classes, label: "Classes", icon: Layers },
  { href: PAGE_COURS_ADMIN, label: "Cours", icon: BookOpen },
  { href: REFERENTIELS_ROUTES.annees, label: "Années universitaires", icon: CalendarRange },
  { href: REFERENTIELS_ROUTES.locaux, label: "Locaux", icon: DoorOpen },
];

/**
 * Onglets des référentiels. Défilement horizontal contrôlé sous `md`
 * (le conteneur dédié défile, jamais la page entière).
 */
export function ReferentielsNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Référentiels" className="-mx-1 overflow-x-auto px-1">
      <ul className="flex w-max gap-1 rounded-xl border border-navy/10 bg-white p-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active ? "bg-navy text-white" : "text-navy/60 hover:bg-page hover:text-navy"
                }`}
              >
                <Icon size={16} strokeWidth={1.75} className="flex-shrink-0" />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
