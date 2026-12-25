"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore, ensureSession, logout as logoutUser } from "./auth";

/**
 * Garde d'un espace ouvert à une liste de rôles, indépendante du tableau de
 * bord par défaut de chacun (lib/routes.ts) : ADMIN entre par exemple dans
 * l'espace Scolarité alors que son tableau de bord est /admin.
 *
 * Sans session, retour à /login. Connecté sans rôle admis, `allowed` vaut
 * false : le layout affiche un message, au lieu d'une boucle vers /login.
 * Confort d'affichage seulement, l'API reste seule juge des droits.
 */
export function useRoleGuard(roles: readonly string[]) {
  const router = useRouter();
  const { user, accessToken, status } = useAuthStore();

  useEffect(() => {
    if (status === "idle") {
      ensureSession()
        .then((restoredUser) => {
          if (!restoredUser) router.push("/login");
        })
        .catch(() => router.push("/login"));
    } else if (status === "ready" && !user) {
      router.push("/login");
    }
  }, [status, user, router]);

  async function logout() {
    await logoutUser();
    router.push("/login");
  }

  const allowed = !!user && user.roles.some((role) => roles.includes(role));

  return { user, accessToken, status, allowed, logout };
}
