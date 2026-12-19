"use client";

import { useState } from "react";
import Link from "next/link";
import { IdentityManagement } from "../_components/IdentityManagement";
import { ComingSoonState } from "../_components/ComingSoonState";

type ParametresTab = "annee" | "utilisateurs" | "integrations";

const TABS: { key: ParametresTab; label: string }[] = [
  { key: "annee", label: "Année académique" },
  { key: "utilisateurs", label: "Utilisateurs & rôles" },
  { key: "integrations", label: "Intégrations" },
];

export default function AdminParametresPage() {
  const [tab, setTab] = useState<ParametresTab>("utilisateurs");

  return (
    <div className="p-6 pb-0">
      <div className="mb-2 flex w-fit gap-1 rounded-xl border border-navy/10 bg-page p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-all ${
              tab === t.key ? "bg-white text-navy shadow-sm" : "text-navy/50 hover:text-navy"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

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
          <ComingSoonState message="Le calendrier des étapes clés de l'année (inscriptions, examens, délibérations) n'est pas encore modélisé côté backend. Nécessite un chantier dédié." />
        </div>
      )}

      {tab === "utilisateurs" && <IdentityManagement />}

      {tab === "integrations" && (
        <div className="p-6 pt-4">
          <ComingSoonState message="Aucune intégration (Moodle, SMTP, SMS, stockage) n'est aujourd'hui pilotable depuis l'administration — la synchronisation Moodle existe comme service technique séparé (services/moodle-service), pas comme réglage on/off pour un admin." />
        </div>
      )}
    </div>
  );
}
