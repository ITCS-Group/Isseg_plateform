"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { InstanceCircuit } from "@/lib/types/conges-scolarite";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { ROLES_ESPACE_SCOLARITE } from "@/app/scolarite/_lib/inscriptions";

/**
 * Adresse mise par l'API dans les notifications de circuit, quels que soient
 * l'objet et le destinataire. La Scolarité est conduite à la demande de congé ;
 * les autres circuits et les autres responsables n'ont pas encore d'écran.
 */
export default function LienCircuitPage({ params }: { params: { id: string } }) {
  const { user, accessToken, status: session, allowed } = useRoleGuard(ROLES_ESPACE_SCOLARITE);
  const router = useRouter();
  const { data, status, error, reload } = useResource<InstanceCircuit>(
    `/circuits/instances/${encodeURIComponent(params.id)}`,
    accessToken,
    allowed,
  );
  const congeId = allowed && data?.entity === "CongeAcademique" ? data.entityId : null;

  useEffect(() => {
    if (congeId) router.replace(`/scolarite/conges/${congeId}`);
  }, [congeId, router]);

  if (session !== "ready" || !user || congeId || (allowed && status === "loading")) {
    return (
      <div className="flex min-h-screen items-center justify-center text-navy/50" role="status">
        Chargement…
      </div>
    );
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-page p-4">
      <div className="w-full max-w-md rounded-2xl border border-navy/10 bg-white p-6 text-center">
        {allowed && status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <>
            <h1 className="text-lg font-semibold text-navy">Écran pas encore disponible</h1>
            <p className="mt-2 text-sm text-navy/60">
              Le suivi de cette démarche n&rsquo;a pas encore d&rsquo;écran pour votre rôle.
            </p>
          </>
        )}
        <button
          type="button"
          onClick={() => router.back()}
          className="mt-4 rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white"
        >
          Revenir à la page précédente
        </button>
      </div>
    </div>
  );
}
