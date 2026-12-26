"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  BookCopy,
  BookMarked,
  BookOpen,
  Bookmark,
  CheckCircle2,
  FileText,
  Repeat,
  Users,
} from "lucide-react";
import { StatCard } from "@isseg/ui";
import { useAuthStore } from "@/lib/auth";
import type { BibliothequeStatsResponseDto } from "@/lib/types/bibliotheque";
import { hasBibliothequeCapability } from "./_lib/permissions";
import { useResource } from "./_lib/useResource";
import { PageHeader } from "./_components/PageHeader";

interface Shortcut {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

/**
 * Tableau de bord de l'espace Bibliothèque. Les compteurs
 * (GET /bibliotheque/stats/dashboard) ne sont demandés que pour les rôles
 * autorisés par le backend — les autres profils (étudiant, enseignant,
 * responsable numérisation) voient uniquement leurs raccourcis, sans appel
 * voué au 403.
 */
export default function BibliothequeDashboardPage() {
  const { accessToken, user } = useAuthStore();
  const roles = user?.roles ?? [];
  const peutVoirStats = hasBibliothequeCapability(roles, "stats", "view");

  const stats = useResource<BibliothequeStatsResponseDto>(
    "/bibliotheque/stats/dashboard",
    accessToken,
    peutVoirStats,
  );

  const shortcuts: Shortcut[] = [];
  if (hasBibliothequeCapability(roles, "ouvrages", "view")) {
    shortcuts.push({
      href: "/bibliotheque/ouvrages",
      label: "Consulter le catalogue",
      description: hasBibliothequeCapability(roles, "reservations", "create")
        ? "Rechercher un ouvrage et le réserver s'il n'est plus disponible."
        : "Rechercher, cataloguer et modifier les ouvrages.",
      icon: BookOpen,
    });
  }
  if (hasBibliothequeCapability(roles, "emprunts", "manage")) {
    shortcuts.push({
      href: "/bibliotheque/emprunts/nouveau",
      label: "Enregistrer un emprunt",
      description: "Prêter un ouvrage à un abonné.",
      icon: Repeat,
    });
  } else if (hasBibliothequeCapability(roles, "emprunts", "view")) {
    shortcuts.push({
      href: "/bibliotheque/emprunts",
      label: "Mes emprunts",
      description: "Suivre vos emprunts en cours et leurs dates de retour.",
      icon: Repeat,
    });
  }
  if (hasBibliothequeCapability(roles, "abonnes", "manage")) {
    shortcuts.push({
      href: "/bibliotheque/abonnes",
      label: "Gérer les abonnés",
      description: "Consulter et inscrire les abonnés de la bibliothèque.",
      icon: Users,
    });
  }
  if (hasBibliothequeCapability(roles, "documents", "view")) {
    shortcuts.push({
      href: hasBibliothequeCapability(roles, "documents", "manage")
        ? "/bibliotheque/documents/nouveau"
        : "/bibliotheque/documents",
      label: hasBibliothequeCapability(roles, "documents", "manage")
        ? "Cataloguer un mémoire ou une thèse"
        : "Mémoires et thèses",
      description: hasBibliothequeCapability(roles, "documents", "manage")
        ? "Enregistrer un document numérisé et ses métadonnées."
        : "Consulter les mémoires et thèses en diffusion libre.",
      icon: FileText,
    });
  }

  shortcuts.push({
    href: "/bibliotheque/publications",
    label: "Publications de l'ISSEG",
    description: "Consulter les ouvrages et les revues parus aux Éditions universitaires.",
    icon: BookMarked,
  });

  const value = (pick: (s: BibliothequeStatsResponseDto) => number) =>
    stats.data ? pick(stats.data).toLocaleString("fr-FR") : undefined;

  return (
    <div>
      <PageHeader title="Tableau de bord Bibliothèque" description={`Bienvenue, ${user?.prenom ?? ""}.`} />

      {peutVoirStats && (
        <section className="mt-6" aria-labelledby="stats-title">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 id="stats-title" className="text-base font-semibold text-navy">
              Chiffres clés
            </h2>
            {stats.status === "error" && (
              <button
                type="button"
                onClick={stats.reload}
                className="self-start rounded-lg border border-navy/20 bg-white px-3 py-1.5 text-sm font-medium text-navy sm:self-auto"
              >
                Réessayer
              </button>
            )}
          </div>
          {stats.status === "error" && (
            <p className="mt-2 text-sm text-status-red" role="alert">
              Impossible de charger les statistiques : {stats.error}
            </p>
          )}
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Ouvrages au catalogue"
              icon={BookOpen}
              status={stats.status}
              value={value((s) => s.totalOuvrages)}
              errorMessage={stats.error}
            />
            <StatCard
              label="Exemplaires disponibles"
              icon={CheckCircle2}
              status={stats.status}
              value={value((s) => s.exemplairesDisponibles)}
              delta={stats.data ? `sur ${stats.data.totalExemplaires.toLocaleString("fr-FR")}` : undefined}
              errorMessage={stats.error}
            />
            <StatCard
              label="Emprunts en cours"
              icon={Repeat}
              status={stats.status}
              value={value((s) => s.empruntsEnCours)}
              errorMessage={stats.error}
            />
            <StatCard
              label="Emprunts en retard"
              icon={AlertTriangle}
              status={stats.status}
              value={value((s) => s.empruntsEnRetard)}
              delta={stats.data && stats.data.empruntsEnRetard > 0 ? "À relancer" : undefined}
              deltaTone="negative"
              errorMessage={stats.error}
            />
            <StatCard
              label="Réservations en attente"
              icon={Bookmark}
              status={stats.status}
              value={value((s) => s.reservationsEnAttente)}
              errorMessage={stats.error}
            />
            <StatCard
              label="Abonnés"
              icon={Users}
              status={stats.status}
              value={value((s) => s.totalAbonnes)}
              errorMessage={stats.error}
            />
            <StatCard
              label="Mémoires et thèses"
              icon={FileText}
              status={stats.status}
              value={value((s) => s.totalDocumentsAcademiques)}
              errorMessage={stats.error}
            />
            <StatCard
              label="Total des exemplaires"
              icon={BookCopy}
              status={stats.status}
              value={value((s) => s.totalExemplaires)}
              errorMessage={stats.error}
            />
          </div>
        </section>
      )}

      {shortcuts.length > 0 && (
        <section className="mt-8" aria-labelledby="shortcuts-title">
          <h2 id="shortcuts-title" className="text-base font-semibold text-navy">
            Accès rapides
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shortcuts.map((s) => {
              const Icon = s.icon;
              return (
                <Link
                  key={s.href}
                  href={s.href}
                  className="flex min-w-0 items-start gap-3 rounded-2xl border border-navy/10 bg-white p-5 transition-colors hover:border-navy/30"
                >
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-gold/15 text-navy">
                    <Icon size={18} strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium text-navy">{s.label}</span>
                    <span className="mt-0.5 block text-sm text-navy/60">{s.description}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
