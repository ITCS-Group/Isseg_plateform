import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { IssegLogo } from "@isseg/ui";

/** Page publique. Le lien porte le code du document : ni indexé, ni transmis à un autre site. */
export const metadata: Metadata = {
  title: "Vérifier un document — ISSEG",
  description: "Vérification des documents établis par l'Institut Supérieur des Sciences de l'Éducation de Guinée",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function VerificationLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-navy text-white">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-4">
          <div className="flex-shrink-0">
            <IssegLogo size={36} />
          </div>
          <div className="min-w-0">
            <p className="text-base font-bold tracking-wide">ISSEG</p>
            <p className="text-xs text-white/70">Institut Supérieur des Sciences de l&rsquo;Éducation de Guinée</p>
          </div>
          <Link
            href="/login"
            className="ml-auto flex-shrink-0 rounded-lg border border-white/30 px-3 py-2 text-sm font-medium hover:bg-white/10"
          >
            Se connecter
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 p-4 md:py-8">{children}</main>
    </div>
  );
}
