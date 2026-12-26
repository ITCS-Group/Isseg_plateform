"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import { SynchroMoodle } from "./SynchroMoodle";

const useLienMoodle = (coursClasseId: string) => {
  const { accessToken } = useAuthStore();
  return useResource<{ url: string }>(`/cours-classes/${encodeURIComponent(coursClasseId)}/lien-moodle`, accessToken);
};

/** `cours` : à donner dans une liste, pour distinguer les liens au lecteur d'écran. */
export function OuvrirMoodle({ url, cours }: { url: string; cours?: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}>
      <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
      Ouvrir dans Moodle
      <span className="sr-only">{cours && ` : ${cours}`} (nouvel onglet)</span>
    </a>
  );
}

/**
 * Accès de l'enseignant à son cours Moodle — GET /cours-classes/:id/lien-moodle.
 * Rien à l'écran quand Moodle n'est pas utilisé ou que le cours n'y est pas (404).
 */
export function LienMoodle({ coursClasseId }: { coursClasseId: string }) {
  const { data, status, errorStatus, reload } = useLienMoodle(coursClasseId);
  if (data) return <OuvrirMoodle url={data.url} />;
  if (status !== "error" || errorStatus === 404) return null;
  return (
    <button type="button" onClick={() => void reload()} className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}>
      Lien Moodle non chargé : réessayer
    </button>
  );
}

/** Cours Moodle d'une classe : son lien et, pour l'ADMIN, la relance de sa synchronisation. */
export function MoodleDeLaClasse({ coursClasseId }: { coursClasseId: string }) {
  const { user } = useAuthStore();
  const { data, status, error, errorStatus, reload } = useLienMoodle(coursClasseId);
  const relance = !!user?.roles.includes("ADMIN");
  // Garde la confirmation à l'écran pendant que le lien est relu.
  const [demandee, setDemandee] = useState(false);
  const absent = status === "error" && errorStatus === 404;

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-navy/10 bg-page p-3">
      {status === "loading" && !data && (
        <p className="text-sm text-navy/60" role="status">
          Recherche du cours Moodle…
        </p>
      )}
      {data && <OuvrirMoodle url={data.url} />}
      {absent && <p className="text-sm text-navy">Aucun cours Moodle n&apos;est disponible pour cette classe.</p>}
      {status === "error" && !absent && <ErrorState message={error} onRetry={() => void reload()} />}
      {relance && (data || absent || demandee) && (
        <SynchroMoodle
          type="COURS_CLASSE"
          id={coursClasseId}
          explication="Renvoie à Moodle le cours, son enseignant et les étudiants de la classe, sans créer de doublon."
          onDone={() => {
            setDemandee(true);
            void reload();
          }}
        />
      )}
    </div>
  );
}
