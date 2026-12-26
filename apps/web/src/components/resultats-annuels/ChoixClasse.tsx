"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth";
import type { AnneeUniversitaireResponseDto, ClasseResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

/**
 * Choix de l'année et de la classe dont on lit les résultats. L'API limite
 * d'elle-même un chef de département aux classes de son périmètre.
 */
export function ChoixClasse({ base, anneeInitiale = "" }: { base: string; anneeInitiale?: string }) {
  const { user, accessToken: token } = useAuthStore();
  const [choix, setChoix] = useState(anneeInitiale);
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");

  const annees = usePaginatedFetch<AnneeUniversitaireResponseDto>("/annees-universitaires", {
    token,
    enabled: !!token,
  });
  const connue = annees.data?.some((a) => a.id === choix);
  const anneeId = (connue && choix) || annees.data?.find((a) => a.estActive)?.id || annees.data?.[0]?.id || "";
  const classes = usePaginatedFetch<ClasseResponseDto>("/classes", {
    token,
    params: q ? { q } : undefined,
    enabled: !!token,
  });

  function chercher(valeur: string) {
    setQ(valeur);
    classes.setPage(1);
  }

  function rechercher(e: FormEvent) {
    e.preventDefault();
    chercher(saisie.trim());
  }

  const echec = [annees, classes].find((r) => r.status === "error");
  const pret = annees.status === "ready" && classes.status === "ready";
  const perimetre = user?.roles.includes("CHEF_DEPARTEMENT")
    ? " Si vous en attendiez une, demandez à l'administrateur de vérifier que vous êtes bien le directeur du département dans l'application."
    : "";

  return (
    <div>
      <PageHeader
        title="Résultats annuels"
        description="Moyennes, mentions et crédits des étudiants d'une classe, calculés à partir des notes publiées."
      />

      <div className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 lg:grid-cols-[16rem_1fr] lg:items-end">
        <Field label="Année universitaire" htmlFor="annee">
          <select
            id="annee"
            value={anneeId}
            onChange={(e) => setChoix(e.target.value)}
            disabled={!annees.data?.length}
            className={INPUT_CLASS}
          >
            {!annees.data?.length && <option value="">Aucune année</option>}
            {annees.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.libelle}
                {a.estActive ? " (active)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Formulaire onSubmit={rechercher} role="search" className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Field label="Classe" htmlFor="recherche">
              <input
                id="recherche"
                type="search"
                maxLength={100}
                value={saisie}
                onChange={(e) => {
                  setSaisie(e.target.value);
                  if (e.target.value === "" && q) chercher("");
                }}
                placeholder="Code ou libellé"
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            Rechercher
          </button>
        </Formulaire>
      </div>

      {echec && <ErrorState message={echec.error} onRetry={echec.refetch} />}
      {!echec && !pret && <LoadingState label="Chargement des classes…" />}
      {pret && !anneeId && <EmptyState message="Aucune année universitaire n'est enregistrée." />}
      {pret && anneeId && !classes.data?.length && (
        <EmptyState
          message={q ? "Aucune classe ne correspond à votre recherche." : `Aucune classe à consulter.${perimetre}`}
        />
      )}
      {pret && anneeId && !!classes.data?.length && (
        <>
          <ul className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
            {classes.data.map((c) => (
              <li key={c.id} className="min-w-0">
                <Link
                  href={`${base}/${c.id}/${anneeId}`}
                  className="block h-full rounded-2xl border border-navy/10 bg-white p-4 transition-colors hover:border-navy/30"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 break-words font-medium text-navy">{c.libelle}</span>
                    <StatusBadge label={c.niveau} className="bg-navy/5 text-navy" />
                  </span>
                  <span className="mt-1 block break-words text-sm text-navy/60">{c.filiere.nom}</span>
                  <span className="mt-1 block break-all font-mono text-xs text-navy/60">{c.codeClasse}</span>
                </Link>
              </li>
            ))}
          </ul>
          {classes.meta && <PaginationBar meta={classes.meta} onPageChange={classes.setPage} itemLabel="classe(s)" />}
        </>
      )}
    </div>
  );
}
