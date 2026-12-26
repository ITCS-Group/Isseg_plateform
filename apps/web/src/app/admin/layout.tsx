"use client";

import { useState, type ReactNode } from "react";
import { useProtectedRoute } from "@/lib/useProtectedRoute";
import { AdminSidebar } from "./_components/AdminSidebar";
import { AdminHeader } from "./_components/AdminHeader";

/**
 * Shell partagé par /admin et toutes ses sous-routes (/admin/parametres/*).
 * Garde RBAC exécutée une seule fois ici — les pages filles ne doivent plus
 * appeler useProtectedRoute elles-mêmes. Tiroir mobile câblé (cf.
 * .claude/agent-responsive-design.md, règle 4).
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user, status, logout } = useProtectedRoute("/admin");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  if (status !== "ready" || !user) {
    return <div className="flex min-h-screen items-center justify-center text-navy/50">Chargement…</div>;
  }

  return (
    <div className="flex min-h-screen">
      <AdminSidebar
        userName={`${user.prenom} ${user.nom}`}
        userRole={user.roles.join(", ")}
        onLogout={logout}
        mobileOpen={mobileNavOpen}
        onMobileClose={() => setMobileNavOpen(false)}
      />
      {/* min-w-0 : un tableau large ne peut pas élargir la colonne (les tableaux
          ont leur propre overflow-x-auto). */}
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminHeader
          userName={`${user.prenom} ${user.nom}`}
          userRole={user.roles.join(", ")}
          onLogout={logout}
          onMenuClick={() => setMobileNavOpen(true)}
        />
        {/* Pas d'overflow sur <main> : c'est la page qui défile. Un overflow ici
            ferait de <main> le repère des éléments `sticky` des pages (onglets
            des paramètres), qui ne resteraient alors jamais en haut de l'écran. */}
        <main className="flex-1 bg-page">{children}</main>
      </div>
    </div>
  );
}
