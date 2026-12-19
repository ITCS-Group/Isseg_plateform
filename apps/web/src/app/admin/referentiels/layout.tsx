"use client";

import type { ReactNode } from "react";
import { useAuthStore } from "@/lib/auth";
import { ReferentielsNav } from "./_components/ReferentielsNav";
import { ROLE_ECRITURE_REFERENTIELS } from "./_lib/referentiels";

/**
 * Sous-espace /admin/referentiels (P0-08). La garde de session et de rôle de
 * l'espace admin est déjà exécutée par admin/layout.tsx ; ce layout ajoute
 * seulement la vérification du rôle exigé par l'API des référentiels
 * (`ADMIN`) — SUPER_ADMIN, admis dans /admin, n'y a pas accès côté backend.
 */
export default function ReferentielsLayout({ children }: { children: ReactNode }) {
  const { user } = useAuthStore();
  const allowed = !!user?.roles.includes(ROLE_ECRITURE_REFERENTIELS);

  return (
    <div className="min-w-0 space-y-4 p-4 md:p-6">
      {allowed ? (
        <>
          <ReferentielsNav />
          <div className="min-w-0">{children}</div>
        </>
      ) : (
        <div className="rounded-2xl border border-navy/10 bg-white p-5" role="alert">
          <h1 className="text-base font-semibold text-navy">Accès réservé au rôle ADMIN</h1>
          <p className="mt-1 text-sm text-navy/60">
            La gestion des référentiels académiques est réservée au rôle ADMIN. Votre profil n&rsquo;y a pas
            accès ; contactez l&rsquo;administrateur de la plateforme si vous pensez qu&rsquo;il s&rsquo;agit
            d&rsquo;une erreur.
          </p>
        </div>
      )}
    </div>
  );
}
