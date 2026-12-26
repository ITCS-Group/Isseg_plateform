"use client";

import { useState } from "react";
import Link from "next/link";
import { IdentityManagement } from "../_components/IdentityManagement";

type ParametresTab = "annee" | "utilisateurs";

const TABS: { key: ParametresTab; label: string }[] = [
  { key: "annee", label: "Année académique" },
  { key: "utilisateurs", label: "Utilisateurs & rôles" },
];

export default function AdminParametresPage() {
  const [tab, setTab] = useState<ParametresTab>("utilisateurs");

  const mainTabs = (
    <div className="pb-2 pt-6">
      <div className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border border-navy/10 bg-page p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`flex-shrink-0 rounded-lg px-4 py-2 text-sm font-medium transition-all ${
              tab === t.key ? "bg-white text-navy shadow-sm" : "text-navy/50 hover:text-navy"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="px-4 md:px-6">
      {/* Les onglets restent en haut de l'écran pendant que le contenu défile.
          Sur « Utilisateurs & rôles », IdentityManagement les place dans son
          propre bloc collant, avec ses sous-onglets, pour ne former qu'un bloc. */}
      {tab !== "utilisateurs" && <div className="sticky top-16 z-20 bg-page">{mainTabs}</div>}

      {tab === "annee" && (
        <div className="space-y-4 p-6 pt-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-navy/10 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 text-sm text-navy/70">
              Les années universitaires (création, dates, activation de l&rsquo;année en cours) se gèrent dans
              les référentiels académiques.
            </p>
            <Link
              href="/admin/referentiels/annees-universitaires"
              className="inline-flex flex-shrink-0 items-center justify-center rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy/90"
            >
              Gérer les années universitaires
            </Link>
          </div>
        </div>
      )}

      {tab === "utilisateurs" && <IdentityManagement header={mainTabs} />}
    </div>
  );
}
