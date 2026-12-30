"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import { SynchroMoodle } from "./SynchroMoodle";

/** Miroir de EtatMoodleResponseDto. `url` n'est donnée que si le cours s'ouvre. */
type EtatMoodle =
  | "INACTIF"
  | "COURS_NON_APPROUVE"
  | "NON_DEMANDE"
  | "EN_COURS"
  | "DISPONIBLE"
  | "ECHEC"
  | "INDETERMINE";

const MESSAGES: Partial<Record<EtatMoodle, string>> = {
  INACTIF: "Moodle n'est pas activé sur cette plateforme.",
  COURS_NON_APPROUVE: "Le cours sera créé dans Moodle une fois approuvé par la DGA Études.",
  NON_DEMANDE: "Le cours n'a pas encore été envoyé à Moodle.",
  EN_COURS: "Le cours est en cours d'envoi vers Moodle. Cela prend quelques minutes.",
  ECHEC: "L'envoi du cours vers Moodle a échoué.",
};
/** États que seul l'administrateur peut débloquer. */
const A_RELANCER: readonly EtatMoodle[] = ["NON_DEMANDE", "ECHEC"];

const useEtatMoodle = (coursClasseId: string) => {
  const { accessToken } = useAuthStore();
  return useResource<{ etat: EtatMoodle; url: string | null }>(
    `/cours-classes/${encodeURIComponent(coursClasseId)}/etat-moodle`,
    accessToken,
  );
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

function Actualiser({ onClick, pending }: { onClick: () => void; pending: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}
    >
      {pending ? "Actualisation…" : "Actualiser"}
    </button>
  );
}

/**
 * Accès de l'enseignant à son cours Moodle, ou ce qui lui manque pour s'ouvrir —
 * GET /cours-classes/:id/etat-moodle. Rien à l'écran quand Moodle n'est pas utilisé.
 */
export function LienMoodle({ coursClasseId }: { coursClasseId: string }) {
  const { data, status, errorStatus, reload } = useEtatMoodle(coursClasseId);
  if (status === "error" && errorStatus !== 404) {
    return (
      <button type="button" onClick={() => void reload()} className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}>
        État Moodle non chargé : réessayer
      </button>
    );
  }
  if (!data || data.etat === "INACTIF") return null;
  if (data.url) return <OuvrirMoodle url={data.url} />;
  return (
    <div className="space-y-2 sm:max-w-xs" role="status">
      <p className="text-sm text-navy/70">
        {MESSAGES[data.etat]}
        {A_RELANCER.includes(data.etat) && " Signalez-le à l'administrateur, qui peut le relancer."}
      </p>
      {data.etat === "EN_COURS" && <Actualiser onClick={() => void reload()} pending={status === "loading"} />}
    </div>
  );
}

/** Cours Moodle d'une classe : son état, son lien et, pour l'ADMIN, la relance de sa synchronisation. */
export function MoodleDeLaClasse({ coursClasseId }: { coursClasseId: string }) {
  const { user } = useAuthStore();
  const { data, status, error, reload } = useEtatMoodle(coursClasseId);
  const admin = !!user?.roles.includes("ADMIN");
  // Garde la confirmation à l'écran pendant que l'état est relu.
  const [demandee, setDemandee] = useState(false);
  const relancable = !!data && data.etat !== "INACTIF" && data.etat !== "COURS_NON_APPROUVE";

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-navy/10 bg-page p-3">
      {status === "loading" && !data && (
        <p className="text-sm text-navy/60" role="status">
          Recherche du cours Moodle…
        </p>
      )}
      {data?.url && <OuvrirMoodle url={data.url} />}
      {data && !data.url && (
        <p className="text-sm text-navy" role="status">
          {MESSAGES[data.etat]}
          {!admin && A_RELANCER.includes(data.etat) && " L'administrateur peut le relancer."}
        </p>
      )}
      {data?.etat === "EN_COURS" && <Actualiser onClick={() => void reload()} pending={status === "loading"} />}
      {status === "error" && <ErrorState message={error} onRetry={() => void reload()} />}
      {admin && (relancable || demandee) && (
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
