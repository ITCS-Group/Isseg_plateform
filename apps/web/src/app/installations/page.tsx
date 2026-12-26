"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ESPACES_INSTALLATIONS } from "@/components/installations/installations";
import { useRoleGuard } from "@/lib/useRoleGuard";

const ROLES = ESPACES_INSTALLATIONS.flatMap((e) => [...e.roles]);

/** Adresse mise par l'API dans les alertes d'écart (`?sectionId=&statut=`) : chacun est conduit dans son espace. */
function Redirection() {
  const { user, allowed } = useRoleGuard(ROLES);
  const router = useRouter();
  const filtres = useSearchParams().toString();
  const page = ESPACES_INSTALLATIONS.find((e) => user?.roles.some((r) => e.roles.includes(r)))?.page;

  useEffect(() => {
    if (user) router.replace(allowed && page ? `${page}/etudiants?${filtres}` : "/");
  }, [user, allowed, page, filtres, router]);

  return null;
}

export default function LienInstallationsPage() {
  return (
    <div className="flex min-h-screen items-center justify-center text-navy/50" role="status">
      Chargement…
      <Suspense>
        <Redirection />
      </Suspense>
    </div>
  );
}
