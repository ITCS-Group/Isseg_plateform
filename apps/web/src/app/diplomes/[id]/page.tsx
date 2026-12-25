"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { ROLES_ESPACE_ETUDIANT } from "@/app/etudiant/_lib/notes";

/**
 * Adresse mise par l'API dans toutes les notifications de diplôme, quel que
 * soit le destinataire. L'étudiant est conduit dans son espace ; les
 * signataires et la Scolarité n'ont pas encore d'écran.
 */
export default function LienDiplomePage({ params }: { params: { id: string } }) {
  const { user, status, allowed } = useRoleGuard(ROLES_ESPACE_ETUDIANT);
  const router = useRouter();

  useEffect(() => {
    if (allowed) router.replace(`/etudiant/diplomes/${encodeURIComponent(params.id)}`);
  }, [allowed, params.id, router]);

  if (status !== "ready" || !user || allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center text-navy/50" role="status">
        Chargement…
      </div>
    );
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-page p-4">
      <div className="w-full max-w-md rounded-2xl border border-navy/10 bg-white p-6 text-center">
        <h1 className="text-lg font-semibold text-navy">Écran pas encore disponible</h1>
        <p className="mt-2 text-sm text-navy/60">
          La consultation et la signature des diplômes n&rsquo;ont pas encore d&rsquo;écran pour votre rôle.
        </p>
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
