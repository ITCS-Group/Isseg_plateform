"use client";

import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { BoutonPdf } from "@/app/etudiant/_components/BoutonPdf";
import type { InscriptionCoursSupportITResponseDto } from "@/lib/types/support-it";

/** Ce qu'il advient de l'attestation, en une phrase. */
function etatAttestation({ attestation: a }: InscriptionCoursSupportITResponseDto, peutDemander: boolean): string {
  if (!a) {
    return peutDemander
      ? "Formation réussie, attestation pas encore demandée."
      : "Formation réussie. L'attestation sera délivrée par le service informatique.";
  }
  if (a.revoqueLe) return `Attestation n° ${a.numero} révoquée le ${formatDate(a.revoqueLe)}.`;
  if (a.statut === "GENERE") return `Attestation n° ${a.numero} du ${formatDate(a.demandeLe)}.`;
  if (a.statut === "ECHEC") return `Attestation n° ${a.numero} : la préparation du PDF a échoué. L'administration peut la relancer.`;
  return `Attestation n° ${a.numero} : le PDF est en préparation.`;
}

/**
 * Attestation d'une formation réussie : téléchargement du PDF, ou demande par
 * le service informatique — POST /inscriptions-support-it/:id/attestation. La
 * demande est sûre à répéter : une attestation en vigueur est renvoyée telle quelle.
 */
export function AttestationFormation({
  inscription,
  peutDemander,
  onChange,
}: {
  inscription: InscriptionCoursSupportITResponseDto;
  peutDemander: boolean;
  onChange: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const a = inscription.attestation;
  const enVigueur = !!a && !a.revoqueLe;

  async function demander() {
    if (submitting) return;
    if ((await run(`/inscriptions-support-it/${inscription.id}/attestation`, "POST")) !== null) onChange();
  }

  return (
    <div className="mt-3 border-t border-navy/10 pt-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 break-words text-sm text-navy/70">{etatAttestation(inscription, peutDemander)}</p>
        <div className="flex-shrink-0">
          {enVigueur && a.fichierId && <BoutonPdf fichierId={a.fichierId} numero={a.numero} />}
          {enVigueur && !a.fichierId && a.statut === "DEMANDE" && (
            <button type="button" onClick={onChange} className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}>
              Actualiser
            </button>
          )}
          {!enVigueur && peutDemander && (
            <button
              type="button"
              onClick={() => void demander()}
              disabled={submitting}
              className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}
            >
              {submitting ? "Demande…" : a ? "Demander une nouvelle attestation" : "Demander l'attestation"}
            </button>
          )}
        </div>
      </div>
      {error && <ErrorState message={error} />}
    </div>
  );
}
