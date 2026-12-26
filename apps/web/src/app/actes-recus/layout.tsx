"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { MailOpen } from "lucide-react";
import { AppHeader, AppSidebar } from "@isseg/ui";
import { AutresEspaces } from "@/components/AutresEspaces";
import { HeaderNotifications } from "@/components/HeaderNotifications";
import { useAuthGuard } from "@/lib/useAuthGuard";

/**
 * Shell des actes reçus : ouvert à tout compte connecté, l'API ne rendant à
 * chacun que ses actes. Le retour à son espace passe par le pied du menu.
 */
export default function ActesRecusLayout({ children }: { children: ReactNode }) {
  const { user, status, logout } = useAuthGuard();
  const router = useRouter();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  if (status !== "ready" || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-navy/50" role="status">
        Chargement…
      </div>
    );
  }

  const userName = `${user.prenom} ${user.nom}`;
  const userRole = user.roles.join(", ");

  return (
    <div className="flex min-h-screen">
      <AppSidebar
        banner="Actes de la Direction"
        items={[{ key: "actes", label: "Actes reçus", icon: MailOpen }]}
        activeKey="actes"
        onSelect={() => router.push("/actes-recus")}
        userName={userName}
        userRole={userRole}
        onLogout={logout}
        footer={<AutresEspaces />}
        mobileOpen={mobileNavOpen}
        onMobileClose={() => setMobileNavOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          userName={userName}
          userRole={userRole}
          onLogout={logout}
          onMenuClick={() => setMobileNavOpen(true)}
          notifications={<HeaderNotifications />}
        />
        <main className="min-w-0 flex-1 overflow-y-auto bg-page p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
