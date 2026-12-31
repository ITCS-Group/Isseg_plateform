"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import { ESPACE_LABORATOIRES, espacesDe } from "@/lib/espaces";
import { useResponsableLaboratoire } from "@/lib/useAccesLaboratoires";

/**
 * Passage aux autres espaces du compte, au pied du menu latéral. Rien pour un
 * compte qui n'en a qu'un. `replie` : menu réduit à ses icônes.
 */
export function AutresEspaces({ replie = false }: { replie?: boolean }) {
  const { user } = useAuthStore();
  const pathname = usePathname();
  const responsable = useResponsableLaboratoire();
  const autres = [...(responsable ? [ESPACE_LABORATOIRES] : []), ...espacesDe(user?.roles ?? [])].filter(
    (e) => pathname !== e.href && !pathname.startsWith(`${e.href}/`),
  );
  if (autres.length === 0) return null;

  return (
    <nav aria-label="Autres espaces" className="flex-shrink-0 border-t border-white/10 px-3 py-3">
      {!replie && <p className="px-3 pb-1 text-xs text-white/60">Autres espaces</p>}
      <ul>
        {autres.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              aria-label={replie ? label : undefined}
              title={replie ? label : undefined}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/70 transition-colors hover:bg-white/5 hover:text-white"
            >
              <Icon size={18} strokeWidth={1.75} className="flex-shrink-0" aria-hidden="true" />
              {!replie && <span className="truncate">{label}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
