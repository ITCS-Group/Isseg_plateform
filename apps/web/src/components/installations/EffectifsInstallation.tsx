"use client";

import Link from "next/link";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { LinkButton } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { useAuthStore } from "@/lib/auth";
import type { EcartsInstallation, LigneEcart } from "@/lib/types/installations";
import { API_ECARTS } from "./installations";
import { SignalerEcart } from "./SignalerEcart";

/** Classes regroupées par section, dans l'ordre reçu. */
function parSection(lignes: LigneEcart[]) {
  const groupes = new Map<string, { section: LigneEcart["section"]; classes: LigneEcart[] }>();
  for (const l of lignes) {
    const cle = l.section?.id ?? "";
    const groupe = groupes.get(cle) ?? { section: l.section, classes: [] };
    groupe.classes.push(l);
    groupes.set(cle, groupe);
  }
  return Array.from(groupes.values());
}

/**
 * Étudiants inscrits et étudiants installés, par section et par classe, pour
 * l'année active — GET /installations/ecarts, dans le périmètre du compte.
 */
export function EffectifsInstallation({ base, peutPrevenir }: { base: string; peutPrevenir: boolean }) {
  const { accessToken } = useAuthStore();
  const { data, status, error, reload } = useResource<EcartsInstallation>(API_ECARTS, accessToken);

  return (
    <div>
      <PageHeader
        title="Installation en section"
        description={`Étudiants inscrits et étudiants présents en section${data ? `, année ${data.annee.libelle}` : ""}.`}
        action={<LinkButton href={`${base}/etudiants`}>Voir les étudiants</LinkButton>}
      />
      {status === "loading" && <LoadingState label="Chargement des effectifs…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {status === "ready" && data?.data.length === 0 && (
        <EmptyState message="Aucun étudiant inscrit dans vos classes pour cette année." />
      )}
      {status === "ready" && data && data.data.length > 0 && (
        <>
          <dl className="mt-6 grid grid-cols-3 gap-3">
            {[
              ["Inscrits", data.totaux.inscrits],
              ["Installés", data.totaux.installes],
              ["Non installés", data.totaux.ecart],
            ].map(([label, nombre]) => (
              <div key={label} className="min-w-0 rounded-2xl border border-navy/10 bg-white p-3 md:p-4">
                <dt className="text-xs text-navy/60 md:text-sm">{label}</dt>
                <dd className="mt-1 text-xl font-semibold text-navy md:text-2xl">{nombre}</dd>
              </div>
            ))}
          </dl>
          {parSection(data.data).map(({ section, classes }) => (
            <section
              key={section?.id ?? "sans"}
              aria-label={section?.libelle ?? "Filières sans section"}
              className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
            >
              <h2 className="break-words text-base font-semibold text-navy">
                {section?.libelle ?? "Filières sans section"}
              </h2>
              {!section && (
                <p className="mt-1 text-sm text-status-orange">
                  Aucun chef de section ne peut installer ces étudiants. L&rsquo;administrateur rattache la filière à une
                  section.
                </p>
              )}
              <ul className="mt-3 divide-y divide-navy/10">
                {classes.map((l) => (
                  <li key={l.classe.id}>
                    <Link
                      href={`${base}/etudiants?classeId=${l.classe.id}`}
                      className="flex flex-col gap-1 py-3 hover:underline sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                    >
                      <span className="min-w-0 break-words text-sm font-medium text-navy">
                        {l.classe.libelle}{" "}
                        <span className="break-all font-mono text-xs font-normal text-navy/60">
                          {l.classe.codeClasse}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm text-navy/70">
                        {l.installes} sur {l.inscrits}
                        {l.ecart > 0 && <span className="text-status-orange">, {l.ecart} non installé(s)</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {peutPrevenir && section && classes.some((l) => l.ecart > 0) && <SignalerEcart section={section} />}
            </section>
          ))}
          {data.meta.total > data.data.length && (
            <p className="mt-3 text-sm text-status-orange">
              Seules les {data.data.length} premières classes sur {data.meta.total} sont affichées ; les totaux les
              comptent toutes.
            </p>
          )}
        </>
      )}
    </div>
  );
}
