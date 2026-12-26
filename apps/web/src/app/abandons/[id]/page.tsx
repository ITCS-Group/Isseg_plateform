"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { PAGE_ABANDONS_ETUDIANT, PAGE_ABANDONS_SCOLARITE } from "@/components/reprises/reprises";
import { ROLES_ESPACE_ETUDIANT } from "@/app/etudiant/_lib/notes";
import { ROLES_ESPACE_SCOLARITE } from "@/app/scolarite/_lib/inscriptions";

/** Adresse mise par l'API dans la réponse à une demande de reprise : chacun est conduit dans son espace. */
export default function LienAbandonPage({ params }: { params: { id: string } }) {
  const { user, status } = useRoleGuard([...ROLES_ESPACE_SCOLARITE, ...ROLES_ESPACE_ETUDIANT]);
  const router = useRouter();
  const agent = !!user && ROLES_ESPACE_SCOLARITE.some((r) => user.roles.includes(r));

  // Un compte sans rôle admis aboutit au message de l'espace étudiant.
  useEffect(() => {
    if (status !== "ready" || !user) return;
    router.replace(`${agent ? PAGE_ABANDONS_SCOLARITE : PAGE_ABANDONS_ETUDIANT}/${encodeURIComponent(params.id)}`);
  }, [status, user, agent, params.id, router]);

  return (
    <div className="flex min-h-screen items-center justify-center text-navy/50" role="status">
      Chargement…
    </div>
  );
}
