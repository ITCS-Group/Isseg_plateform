"use client";

import { useState } from "react";
import { Power } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import type { AnneeUniversitaireResponseDto } from "@/lib/types/referentiels";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useSubmit } from "../_lib/useSubmit";
import { ConfirmPanel } from "./ConfirmPanel";

interface ActivateAnneeSectionProps {
  annee: AnneeUniversitaireResponseDto;
  onActivated: (updated: AnneeUniversitaireResponseDto) => void;
}

/**
 * Activation d'une année universitaire — POST /annees-universitaires/:id/activer.
 * L'API désactive toutes les autres années dans la même transaction ; la
 * confirmation nomme l'année active actuelle (lue via `estActive=true`, une
 * seule ligne) pour que l'administrateur sache laquelle sera désactivée.
 */
export function ActivateAnneeSection({ annee, onActivated }: ActivateAnneeSectionProps) {
  const { accessToken } = useAuthStore();
  const { submitting, error, run, reset } = useSubmit();
  const [confirming, setConfirming] = useState(false);

  const current = usePaginatedFetch<AnneeUniversitaireResponseDto>("/annees-universitaires", {
    token: accessToken,
    limit: 1,
    params: { estActive: "true" },
    enabled: confirming && !!accessToken,
  });
  const anneeActive = current.status === "ready" ? (current.data?.[0] ?? null) : undefined;

  async function handleActivate() {
    const updated = await run<AnneeUniversitaireResponseDto>(
      `/annees-universitaires/${annee.id}/activer`,
      "POST",
    );
    setConfirming(false);
    if (updated) onActivated(updated);
  }

  if (annee.estActive) {
    return (
      <section className="mt-4 rounded-2xl border border-status-green/30 bg-status-green/5 p-4 text-sm text-navy md:p-6">
        <h2 className="text-base font-semibold text-navy">Année en cours</h2>
        <p className="mt-1 text-navy/70">
          Cette année est l&rsquo;année universitaire active. Pour en changer, activez une autre année depuis
          sa fiche : celle-ci sera alors désactivée.
        </p>
      </section>
    );
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="activation-title">
      <h2 id="activation-title" className="text-base font-semibold text-navy">
        Activation
      </h2>
      <p className="mt-1 text-sm text-navy/60">
        Cette année est inactive. L&rsquo;activer en fait l&rsquo;année universitaire en cours pour tous les
        services (inscriptions, frais de scolarité…).
      </p>

      {!confirming && (
        <button
          type="button"
          onClick={() => {
            reset();
            setConfirming(true);
          }}
          className={`${PRIMARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
        >
          <Power size={16} strokeWidth={1.75} />
          Activer
        </button>
      )}

      {confirming && (
        <ConfirmPanel
          id="confirm-activation"
          tone="primary"
          title={`Activer l'année universitaire « ${annee.libelle} » ?`}
          confirmLabel="Confirmer l'activation"
          pendingLabel="Activation…"
          pending={submitting}
          onConfirm={handleActivate}
          onCancel={() => setConfirming(false)}
        >
          {current.status === "loading" && <p role="status">Recherche de l&rsquo;année active actuelle…</p>}
          {current.status === "error" && (
            <p>
              L&rsquo;année active actuelle n&rsquo;a pas pu être lue ({current.error || "erreur réseau"}). Si une
              année est active, elle sera désactivée.{" "}
              <button type="button" onClick={current.refetch} className="font-medium text-navy underline">
                Réessayer
              </button>
            </p>
          )}
          {anneeActive && (
            <p>
              L&rsquo;année active actuelle, <span className="font-medium text-navy">« {anneeActive.libelle} »</span>,
              sera désactivée : une seule année est active à la fois.
            </p>
          )}
          {anneeActive === null && <p>Aucune année n&rsquo;est active actuellement.</p>}
        </ConfirmPanel>
      )}

      {error && <ErrorState message={error} />}
    </section>
  );
}
