"use client";

import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  BookMarked,
  CalendarDays,
  FileText,
  Flag,
  GraduationCap,
  MessageSquare,
  PenLine,
  RotateCcw,
  ScrollText,
  type LucideIcon,
} from "lucide-react";
import { PAGE_ABANDONS_ETUDIANT } from "@/components/reprises/reprises";
import { useAuthStore } from "@/lib/auth";
import type { PresentationNotes } from "@/lib/types/notes-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { badgePresentation } from "./_lib/notes";

const RACCOURCIS: { href: string; label: string; description: string; icon: LucideIcon }[] = [
  {
    href: "/etudiant/cours",
    label: "Mes cours",
    description: "Les cours de votre classe et leur accès dans Moodle.",
    icon: BookMarked,
  },
  {
    href: "/etudiant/resultats",
    label: "Notes publiées",
    description: "Vos notes officielles, cours par cours, et le dépôt d'une réclamation.",
    icon: FileText,
  },
  {
    href: "/etudiant/resultats-annuels",
    label: "Résultats de l'année",
    description: "Moyennes, crédits, cours non validés et progression vers le diplôme.",
    icon: GraduationCap,
  },
  {
    href: "/etudiant/memoire",
    label: "Mémoire de fin d'études",
    description: "Le sujet, l'encadrant, le manuscrit et la soutenance.",
    icon: PenLine,
  },
  {
    href: "/etudiant/reclamations",
    label: "Réclamations",
    description: "Le suivi et la réponse à vos réclamations.",
    icon: MessageSquare,
  },
  {
    href: "/etudiant/releves",
    label: "Relevés de notes",
    description: "La demande et le téléchargement de vos relevés annuels.",
    icon: ScrollText,
  },
  {
    href: "/etudiant/conges",
    label: "Congés académiques",
    description: "L'avancement de vos demandes de congé.",
    icon: CalendarDays,
  },
  {
    href: PAGE_ABANDONS_ETUDIANT,
    label: "Reprise de cours",
    description: "Reprendre vos études après un abandon constaté.",
    icon: RotateCcw,
  },
  {
    href: "/etudiant/documents",
    label: "Documents officiels",
    description: "Les attestations, le certificat de scolarité et vos diplômes.",
    icon: Award,
  },
  {
    href: "/etudiant/signalements",
    label: "Signalements",
    description: "Une erreur d'état civil ou un problème de bourse.",
    icon: Flag,
  },
  {
    href: "/bibliotheque",
    label: "Bibliothèque",
    description: "Le catalogue, les réservations, les mémoires et thèses diffusés.",
    icon: BookOpen,
  },
];

/**
 * Accueil de l'étudiant. N'appelle jamais GET /resultats : cette lecture date
 * la preuve de communication des notes, elle doit rester un geste de
 * l'étudiant (page « Notes publiées »).
 */
export default function EtudiantAccueilPage() {
  const { accessToken, user } = useAuthStore();
  const { data, meta, status, error, refetch } = usePaginatedFetch<PresentationNotes>("/presentations-notes", {
    token: accessToken,
    limit: 5,
    enabled: !!accessToken,
  });

  return (
    <div>
      <PageHeader title={`Bonjour ${user?.prenom ?? ""}`.trim()} description="Vos notes, vos résultats et vos documents à l'ISSEG." />

      <section className="mt-6" aria-labelledby="titre-presentations">
        <h2 id="titre-presentations" className="text-base font-semibold text-navy">
          Notes présentées avant validation
        </h2>
        {status === "loading" && <LoadingState label="Chargement des notes présentées…" />}
        {status === "error" && <ErrorState message={error} onRetry={refetch} />}
        {status === "ready" && data?.length === 0 && (
          <EmptyState message="Aucune note ne vous est présentée en ce moment." />
        )}
        {status === "ready" && data && data.length > 0 && (
          <div className="mt-3 rounded-2xl border border-navy/10 bg-white">
            <ul className="divide-y divide-navy/5">
              {data.map((p) => (
                <li
                  key={p.reponseId}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-navy">{p.coursTitre}</p>
                    <p className="text-xs text-navy/60">Échéance : {formatDateTime(p.echeance)}</p>
                  </div>
                  <div className="flex-shrink-0">
                    <StatusBadge {...badgePresentation(p)} />
                  </div>
                </li>
              ))}
            </ul>
            <Link
              href="/etudiant/presentations-notes"
              className="flex items-center gap-1 border-t border-navy/10 px-4 py-3 text-sm font-medium text-navy hover:bg-page"
            >
              {meta && meta.total > data.length ? `Voir les ${meta.total} cours` : "Voir les notes et répondre"}
              <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        )}
      </section>

      <nav className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Accès rapides">
        {RACCOURCIS.map(({ href, label, description, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="min-w-0 rounded-2xl border border-navy/10 bg-white p-5 hover:border-navy/30"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-page text-navy">
              <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-semibold text-navy">{label}</p>
            <p className="mt-1 text-sm text-navy/60">{description}</p>
          </Link>
        ))}
      </nav>
    </div>
  );
}
