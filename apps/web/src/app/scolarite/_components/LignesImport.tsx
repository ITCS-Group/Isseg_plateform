"use client";

import { useState } from "react";
import Link from "next/link";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { useAuthStore } from "@/lib/auth";
import type { ImportParcoursupDetail, LigneImport, StatutLigne } from "@/lib/types/imports-parcoursup";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { dateDuFichier, LIGNES, MOTIF_IMPORT_MAX, STATUTS_LIGNE } from "../_lib/imports";

/** Une ligne du fichier ; elle peut être écartée tant que l'import n'est pas validé. */
function Ligne({
  ligne: l,
  chemin,
  ecartable,
  onEcartee,
}: {
  ligne: LigneImport;
  chemin: string;
  ecartable: boolean;
  onEcartee: () => void;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [ouvert, setOuvert] = useState(false);
  const identite = [l.prenom, l.nom].filter(Boolean).join(" ") || "Sans nom";
  const details = [
    l.ine ? `INE ${l.ine}` : "Sans INE",
    l.dateNaissance && `né(e) le ${dateDuFichier(l.dateNaissance)}`,
    l.codeClasse && `classe ${l.codeClasse}`,
    l.email,
  ].filter(Boolean);

  async function ecarter(motif: string) {
    if (await run(`${chemin}/${l.id}/ecart`, "POST", { motif })) onEcartee();
  }

  return (
    <li className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 break-words text-sm font-medium text-navy">{identite}</span>
            <StatusBadge label={LIGNES[l.statut].label} className={LIGNES[l.statut].className} />
          </p>
          <p className="mt-1 break-words text-xs text-navy/60">
            Ligne {l.numero} · {details.join(" · ")}
          </p>
          {l.motifs.length > 0 && (
            <ul className={`mt-2 space-y-1 text-sm ${l.statut === "REJETEE" ? "text-status-red" : "text-navy/70"}`}>
              {l.motifs.map((m) => (
                <li key={m} className="break-words">
                  {m}
                </li>
              ))}
            </ul>
          )}
          {l.dossierId && (
            <Link
              href={`/scolarite/dossiers/${l.dossierId}`}
              className="mt-2 inline-block text-sm font-medium text-navy underline underline-offset-2"
            >
              Voir le dossier
            </Link>
          )}
        </div>
        {ecartable && !ouvert && (
          <button
            type="button"
            onClick={() => setOuvert(true)}
            aria-label={`Écarter la ligne ${l.numero}, ${identite}`}
            className={`${SECONDARY_BUTTON_CLASS} shrink-0`}
          >
            Écarter
          </button>
        )}
      </div>
      {ouvert && (
        <MotifForm
          id={`motif-${l.id}`}
          label="Pourquoi écarter cette ligne ?"
          hint="Aucun dossier ne sera créé pour elle dans cet import. Le motif est conservé."
          max={MOTIF_IMPORT_MAX}
          submitLabel="Écarter la ligne"
          pending={submitting}
          error={error}
          onSubmit={ecarter}
          onCancel={() => {
            reset();
            setOuvert(false);
          }}
        />
      )}
    </li>
  );
}

/**
 * Bilan de l'import et ses lignes — GET /imports-parcoursup/:id/lignes. Chaque
 * nombre du bilan filtre la liste. À remonter quand l'import change d'état.
 */
export function LignesImport({
  importe: i,
  modifiable,
  onChange,
}: {
  importe: ImportParcoursupDetail;
  modifiable: boolean;
  onChange: () => void;
}) {
  const { accessToken } = useAuthStore();
  // Les refus d'abord : ce sont eux qui demandent une correction.
  const [statut, setStatut] = useState<StatutLigne | "">(i.bilan.REJETEE > 0 ? "REJETEE" : "");
  const chemin = `/imports-parcoursup/${i.id}/lignes`;
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<LigneImport>(chemin, {
    token: accessToken,
    limit: 20,
    params: statut ? { statut } : {},
    enabled: !!accessToken,
  });
  const filtres: { cle: StatutLigne | ""; label: string; nombre: number }[] = [
    { cle: "", label: "Toutes", nombre: i.nombreLignes },
    ...STATUTS_LIGNE.filter((s) => i.bilan[s] > 0).map((s) => ({
      cle: s,
      label: LIGNES[s].pluriel,
      nombre: i.bilan[s],
    })),
  ];

  return (
    <section aria-labelledby="titre-lignes" className="mt-6">
      <h2 id="titre-lignes" className="text-base font-semibold text-navy">
        Lignes du fichier
      </h2>
      <div role="group" aria-label="Filtrer les lignes" className="mt-3 flex flex-wrap gap-2">
        {filtres.map((f) => (
          <button
            key={f.cle}
            type="button"
            aria-pressed={statut === f.cle}
            onClick={() => {
              setStatut(f.cle);
              setPage(1);
            }}
            className={`rounded-lg border px-3 py-2 text-sm transition-colors ${
              statut === f.cle
                ? "border-navy bg-navy text-white"
                : "border-navy/20 bg-white text-navy hover:border-navy/40"
            }`}
          >
            {f.label} <span className="font-semibold">{f.nombre}</span>
          </button>
        ))}
      </div>

      {status === "loading" && <LoadingState label="Chargement des lignes…" />}
      {status === "error" && <ErrorState message={error} onRetry={refetch} />}
      {status === "ready" && data?.length === 0 && <EmptyState message="Aucune ligne dans cet état." />}
      {status === "ready" && data && data.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-navy/10 rounded-2xl border border-navy/10 bg-white">
            {data.map((l) => (
              <Ligne
                key={l.id}
                ligne={l}
                chemin={chemin}
                ecartable={modifiable && (l.statut === "A_CREER" || l.statut === "A_RATTACHER")}
                onEcartee={() => {
                  refetch();
                  onChange();
                }}
              />
            ))}
          </ul>
          {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="ligne(s)" />}
        </>
      )}
    </section>
  );
}
