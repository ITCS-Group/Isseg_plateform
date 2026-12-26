"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useRoleGuard } from "@/lib/useRoleGuard";
import { ROLES_ESPACE_ENSEIGNANT } from "@/app/enseignant/_lib/saisie";
import { ROLES_ESPACE_ETUDIANT } from "@/app/etudiant/_lib/notes";
import { PAGE_MEMOIRES, PAGE_MEMOIRES_ENSEIGNANT, ROLES_LECTURE_MEMOIRES } from "@/app/pedagogie/_lib/memoires";

/** Le premier espace ouvert au compte l'emporte ; la fiche y est la même, avis de l'encadrant compris. */
const PAGES: { page: string; roles: readonly string[] }[] = [
  { page: PAGE_MEMOIRES, roles: ROLES_LECTURE_MEMOIRES },
  { page: PAGE_MEMOIRES_ENSEIGNANT, roles: ROLES_ESPACE_ENSEIGNANT },
  { page: "/etudiant/memoire", roles: ROLES_ESPACE_ETUDIANT },
];
const ROLES_AVEC_ECRAN = PAGES.flatMap((p) => p.roles);

/**
 * Adresse mise par l'API dans toutes les notifications de mémoire, quel que
 * soit le destinataire. Chacun est conduit dans son espace ; un membre du
 * personnel sans rôle enseignant n'a pas encore d'écran.
 */
export default function LienMemoirePage({ params }: { params: { id: string } }) {
  const { user, status, allowed } = useRoleGuard(ROLES_AVEC_ECRAN);
  const router = useRouter();
  const page = PAGES.find((p) => user?.roles.some((r) => p.roles.includes(r)))?.page;

  useEffect(() => {
    if (allowed && page) router.replace(`${page}/${encodeURIComponent(params.id)}`);
  }, [allowed, page, params.id, router]);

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
          Le suivi des mémoires n&rsquo;a pas encore d&rsquo;écran pour votre rôle.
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
