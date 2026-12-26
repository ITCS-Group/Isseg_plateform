"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { Reprise } from "@/lib/types/abandons";
import type { InstanceCircuit } from "@/lib/types/conges-scolarite";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { ROLES_ESPACE_DIRECTION } from "@/app/direction/_lib/diplomes";
import { ROLES_ESPACE_ETUDIANT } from "@/app/etudiant/_lib/notes";
import { ROLES_ESPACE_PEDAGOGIE } from "@/app/pedagogie/_lib/diplomes";
import { ROLES_ESPACE_SCOLARITE } from "@/app/scolarite/_lib/inscriptions";
import {
  PAGE_ABANDONS_ETUDIANT,
  PAGE_ABANDONS_SCOLARITE,
  PAGE_REPRISES_COURRIER,
  PAGE_REPRISES_PEDAGOGIE,
} from "@/components/reprises/reprises";

/** Écrans d'une demande de reprise ; `parAbandon` : la fiche s'ouvre par l'abandon, et non par la demande. */
const REPRISES: { page: string; roles: readonly string[]; parAbandon?: boolean }[] = [
  { page: PAGE_ABANDONS_SCOLARITE, roles: ROLES_ESPACE_SCOLARITE, parAbandon: true },
  { page: PAGE_REPRISES_PEDAGOGIE, roles: ROLES_ESPACE_PEDAGOGIE },
  { page: PAGE_REPRISES_COURRIER, roles: ["SECRETARIAT_CENTRAL"] },
  { page: PAGE_ABANDONS_ETUDIANT, roles: ROLES_ESPACE_ETUDIANT, parAbandon: true },
];

const ROLES_AVEC_ECRAN = [
  ...ROLES_ESPACE_DIRECTION,
  ...ROLES_ESPACE_SCOLARITE,
  ...REPRISES.flatMap((r) => r.roles),
];

/** Fiche de l'objet du circuit dans l'espace du compte ; `null` s'il n'y en a pas pour ses rôles. */
function adresse(instance: InstanceCircuit, roles: string[]): string | null {
  const a = (admis: readonly string[]) => admis.some((r) => roles.includes(r));
  if (instance.entity === "CongeAcademique") {
    if (a(ROLES_ESPACE_DIRECTION)) return `/direction/conges/${instance.entityId}`;
    return a(ROLES_ESPACE_SCOLARITE) ? `/scolarite/conges/${instance.entityId}` : null;
  }
  if (instance.entity !== "Abandon") return null;
  const charges = (instance as Reprise).etapeCourante?.roles.filter((r) => roles.includes(r)) ?? [];
  // Compte à plusieurs rôles : d'abord l'espace du rôle qui doit agir.
  const ecran = REPRISES.find((r) => charges.some((c) => r.roles.includes(c))) ?? REPRISES.find((r) => a(r.roles));
  return ecran ? `${ecran.page}/${ecran.parAbandon ? instance.entityId : instance.id}` : null;
}

/**
 * Adresse mise par l'API dans les notifications de circuit, quels que soient
 * l'objet et le destinataire. Chacun est conduit à la demande de congé ou de
 * reprise dans son espace.
 */
export default function LienCircuitPage({ params }: { params: { id: string } }) {
  const { user, accessToken, status: session, allowed } = useRoleGuard(ROLES_AVEC_ECRAN);
  const router = useRouter();
  const { data, status, error, reload } = useResource<InstanceCircuit>(
    `/circuits/instances/${encodeURIComponent(params.id)}`,
    accessToken,
    allowed,
  );
  const page = allowed && data && user ? adresse(data, user.roles) : null;

  useEffect(() => {
    if (page) router.replace(page);
  }, [page, router]);

  if (session !== "ready" || !user || page || (allowed && status === "loading")) {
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
