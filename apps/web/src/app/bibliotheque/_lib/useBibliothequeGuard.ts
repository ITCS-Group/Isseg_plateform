"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore, ensureSession, logout as logoutUser } from "@/lib/auth";
import { canAccessBibliotheque } from "./permissions";

/**
 * Garde de l'espace /bibliotheque. Même mécanique de session que
 * useProtectedRoute (restauration via ensureSession(), redirection vers
 * /login sans session), mais l'autorisation repose sur la liste des rôles
 * ayant accès au module (BIBLIOTHEQUE_SPACE_ROLES) et non sur
 * ROLE_DASHBOARD_ROUTES : RESPONSABLE_NUMERISATION, ETUDIANT ou ENSEIGNANT
 * ont un autre tableau de bord par défaut mais restent légitimes ici.
 *
 * Un utilisateur connecté sans rôle admis n'est pas renvoyé vers /login
 * (il y serait bloqué en boucle) : `allowed` vaut false et le layout affiche
 * un message explicite.
 */
export function useBibliothequeGuard() {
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

  const allowed = !!user && canAccessBibliotheque(user.roles);

  return { user, accessToken, status, allowed, logout };
}
