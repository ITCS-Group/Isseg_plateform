"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { ROLES_ESPACE_DIRECTION } from "@/app/direction/_lib/diplomes";
import { ROLES_ESPACE_ETUDIANT } from "@/app/etudiant/_lib/notes";
import { ROLES_SIGNATURE_DEPARTEMENT } from "@/app/pedagogie/_lib/diplomes";
import { ROLES_DIPLOMES } from "@/app/scolarite/_lib/diplomes";

/** Espace qui suit le diplôme, selon le rôle. */
const ESPACES = [
  { espace: "scolarite", roles: ROLES_DIPLOMES },
  { espace: "direction", roles: ROLES_ESPACE_DIRECTION },
  { espace: "pedagogie", roles: ROLES_SIGNATURE_DEPARTEMENT },
  { espace: "etudiant", roles: ROLES_ESPACE_ETUDIANT },
];
const ROLES_AVEC_ECRAN = ESPACES.flatMap((e) => [...e.roles]);

/**
 * Adresse mise par l'API dans toutes les notifications de diplôme, quel que
 * soit le destinataire. Chacun est conduit dans son espace.
 */
export default function LienDiplomePage({ params }: { params: { id: string } }) {
  const { user, status, allowed } = useRoleGuard(ROLES_AVEC_ECRAN);
  const router = useRouter();
  const espace = ESPACES.find((e) => e.roles.some((r) => user?.roles.includes(r)))?.espace;

  useEffect(() => {
    if (allowed && espace) router.replace(`/${espace}/diplomes/${encodeURIComponent(params.id)}`);
  }, [allowed, espace, params.id, router]);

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
          Le suivi des diplômes n&rsquo;a pas encore d&rsquo;écran pour votre rôle.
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
