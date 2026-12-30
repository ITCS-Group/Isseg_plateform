"use client";

import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import { ajouterJours, aujourdhui, dateLongue, heures, lundiDe, nomSalle, type Seance } from "./emploi-du-temps";

const BADGES: Partial<Record<Seance["statut"], { label: string; className: string }>> = {
  ANNULEE: { label: "Annulée", className: "bg-status-red/10 text-status-red" },
  DEPLACEE: { label: "Déplacée", className: "bg-status-orange/10 text-status-orange" },
  REPORT: { label: "Séance reportée ici", className: "bg-status-green/10 text-status-green" },
};

/** Ce qui a changé pour cette séance, en une phrase. */
function changement({ statut, autre }: Seance): string {
  if (!autre) return "";
  const place = `${dateLongue(autre.date)}, ${heures(autre)}`;
  if (statut === "DEPLACEE") return `Aura lieu le ${place}.`;
  if (statut === "REPORT") return `Prévue à l'origine le ${place}.`;
  return "";
}

interface SemaineSeancesProps {
  /** Route de l'API, sans la période ; peut déjà porter un filtre. */
  chemin: string;
  /** Date affichée à l'ouverture. */
  dateInitiale?: string;
  /** Précision propre à l'espace : la classe pour l'enseignant, l'enseignant pour l'étudiant. */
  detail: (seance: Seance) => string;
  /** Actions sous une séance ; `recharger` relit la semaine. */
  actions?: (seance: Seance, recharger: () => void) => ReactNode;
}

/** Séances d'une semaine, jour par jour, avec les annulations et les reports. */
export function SemaineSeances({ chemin, dateInitiale, detail, actions }: SemaineSeancesProps) {
  const { accessToken } = useAuthStore();
  const [lundi, setLundi] = useState(() => lundiDe(dateInitiale ?? aujourdhui()));
  const dimanche = ajouterJours(lundi, 6);
  const { data, status, error, reload } = useResource<Seance[]>(
    `${chemin}${chemin.includes("?") ? "&" : "?"}du=${lundi}&au=${dimanche}`,
    accessToken,
  );
  const jour = aujourdhui();
  const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i))
    .map((date) => ({ date, seances: (data ?? []).filter((s) => s.date === date) }))
    .filter((j) => j.seances.length > 0);

  return (
    <section aria-label="Séances de la semaine">
      <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-medium text-navy" aria-live="polite">
          Semaine du {formatDate(lundi)} au {formatDate(dimanche)}
        </p>
        <div className="grid grid-cols-[auto_1fr_auto] gap-2">
          <button
            type="button"
            onClick={() => setLundi(ajouterJours(lundi, -7))}
            aria-label="Semaine précédente"
            className={`${SECONDARY_BUTTON_CLASS} px-3`}
          >
            <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setLundi(lundiDe(jour))} className={SECONDARY_BUTTON_CLASS}>
            Cette semaine
          </button>
          <button
            type="button"
            onClick={() => setLundi(ajouterJours(lundi, 7))}
            aria-label="Semaine suivante"
            className={`${SECONDARY_BUTTON_CLASS} px-3`}
          >
            <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {status === "loading" && <LoadingState label="Chargement de la semaine…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && jours.length === 0 && <EmptyState message="Aucune séance cette semaine." />}
      {status === "ready" && (
        <ol className="mt-4 space-y-4">
          {jours.map(({ date, seances }) => (
            <li key={date} className="rounded-2xl border border-navy/10 bg-white p-4">
              <h2 className="text-sm font-semibold text-navy first-letter:uppercase">
                {dateLongue(date)}
                {date === jour && <span className="font-normal text-navy/60"> · aujourd&rsquo;hui</span>}
              </h2>
              <ul className="mt-2 divide-y divide-navy/10">
                {seances.map((s) => {
                  const badge = BADGES[s.statut];
                  const nAPasLieu = s.statut === "ANNULEE" || s.statut === "DEPLACEE";
                  return (
                    <li key={`${s.creneauId}-${s.statut}-${s.heureDebut}`} className="py-3 last:pb-0">
                      <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                        <p
                          className={`flex-shrink-0 text-sm font-medium tabular-nums sm:w-28 ${
                            nAPasLieu ? "text-navy/50 line-through" : "text-navy"
                          }`}
                        >
                          {heures(s)}
                        </p>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <p className="min-w-0 break-words font-medium text-navy">{s.cours.titre}</p>
                            {badge && <StatusBadge {...badge} />}
                          </div>
                          <p className="mt-0.5 break-words text-sm text-navy/70">{detail(s)}</p>
                          {!nAPasLieu && <p className="mt-0.5 break-words text-sm text-navy/70">{nomSalle(s.local)}</p>}
                          {s.autre && <p className="mt-0.5 break-words text-sm text-navy/70">{changement(s)}</p>}
                          {s.motif && <p className="mt-0.5 break-words text-sm text-navy/70">Motif : {s.motif}</p>}
                          {actions?.(s, reload)}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
