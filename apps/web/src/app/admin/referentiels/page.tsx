"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { BookOpen, Building2, CalendarRange, DoorOpen, GraduationCap, Layers, Network } from "lucide-react";
import { PAGE_COURS_ADMIN } from "@/components/cours/cours";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { REFERENTIELS_ROUTES } from "./_lib/referentiels";

interface Card {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
}

const CARDS: Card[] = [
  {
    href: REFERENTIELS_ROUTES.departements,
    title: "Départements",
    description: "Les départements de l'institut, auxquels se rattachent les filières.",
    icon: Building2,
  },
  {
    href: REFERENTIELS_ROUTES.sections,
    title: "Sections",
    description: "Les sections de chaque département et leur chef, premier validateur des notes.",
    icon: Network,
  },
  {
    href: REFERENTIELS_ROUTES.filieres,
    title: "Filières",
    description: "Les parcours de formation, rattachés ou non à un département et à une section.",
    icon: GraduationCap,
  },
  {
    href: REFERENTIELS_ROUTES.classes,
    title: "Classes",
    description: "Les classes par filière et par niveau (L1 à M2).",
    icon: Layers,
  },
  {
    href: PAGE_COURS_ADMIN,
    title: "Cours",
    description: "Les cours approuvés et les classes auxquelles ils sont donnés.",
    icon: BookOpen,
  },
  {
    href: REFERENTIELS_ROUTES.annees,
    title: "Années universitaires",
    description: "Le calendrier des années ; une seule année est active à la fois.",
    icon: CalendarRange,
  },
  {
    href: REFERENTIELS_ROUTES.locaux,
    title: "Locaux",
    description: "Les salles et bureaux, par bâtiment, pour situer les travaux et les équipements.",
    icon: DoorOpen,
  },
];

/** Accueil des référentiels : accès aux listes. */
export default function ReferentielsPage() {
  return (
    <div>
      <PageHeader
        title="Référentiels"
        description="Départements, sections, filières, classes, années universitaires et locaux communs à tous les services."
      />
      <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <li key={card.href} className="min-w-0">
              <Link
                href={card.href}
                className="flex h-full flex-col gap-2 rounded-2xl border border-navy/10 bg-white p-5 transition-colors hover:border-navy/30"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold/10 text-gold">
                  <Icon size={20} strokeWidth={1.75} />
                </span>
                <span className="font-semibold text-navy">{card.title}</span>
                <span className="text-sm text-navy/60">{card.description}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
