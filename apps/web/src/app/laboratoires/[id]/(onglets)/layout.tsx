"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { DetailItem, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { LaboratoireDetail } from "@/lib/types/laboratoires";
import { LaboratoireCourant } from "../../_components/LaboratoireCourant";
import { API_LABORATOIRES, gereLaboratoires, PAGE_LABORATOIRES, pageLaboratoire } from "../../_lib/laboratoires";

const ONGLETS = [
  { chemin: "", label: "Séances" },
  { chemin: "/consommables", label: "Consommables" },
  { chemin: "/equipements", label: "Matériel" },
  { chemin: "/bilan", label: "Bilan" },
];

/** En-tête et onglets d'un laboratoire — GET /laboratoires/:id. */
export default function OngletsLaboratoire({ params, children }: { params: { id: string }; children: ReactNode }) {
  const { accessToken, user } = useAuthStore();
  const pathname = usePathname();
  const base = pageLaboratoire(params.id);
  const {
    data: l,
    status,
    error,
    reload,
  } = useResource<LaboratoireDetail>(`${API_LABORATOIRES}/${encodeURIComponent(params.id)}`, accessToken);
  const retour = <BackLink href={PAGE_LABORATOIRES} label="Retour aux laboratoires" />;

  if (!l) {
    return (
      <div>
        {retour}
        {status === "error" ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <LoadingState label="Chargement du laboratoire…" />
        )}
      </div>
    );
  }

  return (
    <LaboratoireCourant value={{ laboratoire: l, recharger: reload }}>
      {retour}
      <div className="mt-3">
        <PageHeader
          title={l.libelle}
          description={l.code}
          action={
            gereLaboratoires(user?.roles) && (
              <Link href={`${base}/modifier`} className={SECONDARY_BUTTON_CLASS}>
                Modifier la fiche
              </Link>
            )
          }
        />
      </div>
      {!l.actif && (
        <p className="mt-3 rounded-xl border border-navy/10 bg-white p-3 text-sm text-navy/70">
          Ce laboratoire est désactivé : il se consulte, sans nouvelle saisie.
        </p>
      )}
      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <DetailItem label="Responsable">
            {l.responsable ? `${l.responsable.prenom} ${l.responsable.nom}` : "Aucun"}
          </DetailItem>
          <DetailItem label="Local">
            {l.local ? `${l.local.code}, ${l.local.libelle} (${l.local.batiment})` : "Non renseigné"}
          </DetailItem>
          <DetailItem label="Consommables">
            {l.consommables}
            {l.consommablesSousSeuil > 0 && (
              <span className="text-status-orange">, dont {l.consommablesSousSeuil} en stock bas</span>
            )}
          </DetailItem>
          <DetailItem label="Matériel">
            {l.equipements} désignation(s)
            {l.equipementsEnPanne > 0 && (
              <span className="text-status-orange">, {l.equipementsEnPanne} avec une panne</span>
            )}
          </DetailItem>
        </dl>
      </section>
      <nav aria-label="Rubriques du laboratoire" className="-mx-1 mt-4 overflow-x-auto px-1">
        <ul className="flex w-max gap-1 rounded-xl border border-navy/10 bg-white p-1">
          {ONGLETS.map(({ chemin, label }) => {
            const href = `${base}${chemin}`;
            const actif = chemin ? pathname.startsWith(href) : pathname === base;
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={actif ? "page" : undefined}
                  className={`block whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    actif ? "bg-navy text-white" : "text-navy/60 hover:bg-page hover:text-navy"
                  }`}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {children}
    </LaboratoireCourant>
  );
}
