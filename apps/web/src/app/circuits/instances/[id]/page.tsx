"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { InstanceCircuit } from "@/lib/types/conges-scolarite";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { ROLES_ESPACE_DIRECTION } from "@/app/direction/_lib/diplomes";
import { ROLES_ESPACE_SCOLARITE } from "@/app/scolarite/_lib/inscriptions";

const ROLES_AVEC_ECRAN = [...ROLES_ESPACE_DIRECTION, ...ROLES_ESPACE_SCOLARITE];

/**
 * Adresse mise par l'API dans les notifications de circuit, quels que soient
 * l'objet et le destinataire. La Scolarité et la direction sont conduites à la
 * demande de congé, chacune dans son espace ; les autres circuits et les autres responsables n'ont pas encore d'écran.
 */
export default function LienCircuitPage({ params }: { params: { id: string } }) {
  const { user, accessToken, status: session, allowed } = useRoleGuard(ROLES_AVEC_ECRAN);
  const router = useRouter();
  const { data, status, error, reload } = useResource<InstanceCircuit>(
    `/circuits/instances/${encodeURIComponent(params.id)}`,
    accessToken,
    allowed,
  );
  const direction = !!user && ROLES_ESPACE_DIRECTION.some((r) => user.roles.includes(r));
  const congeId = allowed && data?.entity === "CongeAcademique" ? data.entityId : null;

  useEffect(() => {
    if (congeId) router.replace(`/${direction ? "direction" : "scolarite"}/conges/${congeId}`);
  }, [congeId, direction, router]);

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
