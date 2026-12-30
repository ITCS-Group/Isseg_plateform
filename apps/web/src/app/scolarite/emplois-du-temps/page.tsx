"use client";

import { useState } from "react";
import Link from "next/link";
import { EntityPicker, type PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import {
  API_EMPLOIS_DU_TEMPS,
  aujourdhui,
  nomSemestre,
  PAGE_SEMESTRES,
  ROLES_SAISIE_EMPLOI,
  type Semestre,
} from "@/components/emploi-du-temps/emploi-du-temps";
import { SemaineSeances } from "@/components/emploi-du-temps/SemaineSeances";
import { useAuthStore } from "@/lib/auth";
import type { ClasseResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { ActionsSeance } from "./_components/ActionsSeance";
import { SemaineType } from "./_components/SemaineType";

const VUES = [
  { cle: "type", label: "Semaine type" },
  { cle: "seances", label: "Séances" },
] as const;

/** Le semestre en cours, sinon le prochain, sinon le plus récent. */
function semestreParDefaut(semestres: Semestre[]): Semestre | undefined {
  const jour = aujourdhui();
  const parDate = [...semestres].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
  return parDate.find((s) => s.dateFin >= jour) ?? parDate[parDate.length - 1];
}

/** Emploi du temps d'une classe : sa semaine type, puis les séances une par une. */
export default function EmploisDuTempsPage() {
  const { accessToken, user } = useAuthStore();
  const semestres = usePaginatedFetch<Semestre>(`${API_EMPLOIS_DU_TEMPS}/semestres`, {
    token: accessToken,
    limit: 20,
    enabled: !!accessToken,
  });
  const [choix, setChoix] = useState("");
  const [classe, setClasse] = useState<PickerOption | null>(null);
  const [vue, setVue] = useState<(typeof VUES)[number]["cle"]>("type");
  const [message, setMessage] = useState("");

  const peutSaisir = !!user?.roles.some((r) => ROLES_SAISIE_EMPLOI.includes(r));
  const liste = semestres.data ?? [];
  const semestre = liste.find((s) => s.id === choix) ?? semestreParDefaut(liste);
  const jour = aujourdhui();
  const dansLeSemestre = !!semestre && jour >= semestre.dateDebut && jour <= semestre.dateFin;

  return (
    <div>
      <PageHeader
        title="Emplois du temps"
        description="La semaine type d'une classe se répète tout le semestre. Une séance peut ensuite être annulée ou déplacée."
        action={
          <Link href={PAGE_SEMESTRES} className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}>
            Dates des semestres
          </Link>
        }
      />

      {semestres.status === "loading" && !semestres.data && <LoadingState label="Chargement des semestres…" />}
      {semestres.status === "error" && <ErrorState message={semestres.error} onRetry={semestres.refetch} />}
      {semestres.status === "ready" && !semestre && (
        <EmptyState
          message={
            peutSaisir
              ? "Aucun semestre n'est défini. Commencez par fixer ses dates avec « Dates des semestres »."
              : "Aucun semestre n'est défini : la Scolarité doit d'abord en fixer les dates."
          }
        />
      )}

      {semestre && (
        <>
          <div className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-navy/10 bg-white p-4 lg:grid-cols-2">
            <Field label="Semestre" htmlFor="semestre">
              <select
                id="semestre"
                value={semestre.id}
                onChange={(e) => {
                  setChoix(e.target.value);
                  setMessage("");
                }}
                className={INPUT_CLASS}
              >
                {liste.map((s) => (
                  <option key={s.id} value={s.id}>
                    {nomSemestre(s)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Classe" htmlFor="classe">
              <EntityPicker<ClasseResponseDto>
                id="classe"
                path="/classes"
                value={classe}
                onChange={(c) => {
                  setClasse(c);
                  setMessage("");
                }}
                toOption={(c) => ({ id: c.id, primary: c.codeClasse, secondary: c.libelle })}
                emptyLabel="Choisissez une classe"
                searchLabel="Rechercher une classe par code ou libellé"
                itemLabel="classe(s)"
                noItemsLabel="Aucune classe enregistrée."
              />
            </Field>
          </div>

          {!classe ? (
            <EmptyState message="Choisissez une classe pour voir son emploi du temps." />
          ) : (
            <>
              <div className="mt-4 flex gap-2" role="group" aria-label="Affichage">
                {VUES.map((v) => (
                  <button
                    key={v.cle}
                    type="button"
                    aria-pressed={vue === v.cle}
                    onClick={() => {
                      setVue(v.cle);
                      setMessage("");
                    }}
                    className={`min-h-[2.75rem] flex-1 rounded-lg border px-4 py-2 text-sm font-medium sm:min-h-[2.5rem] sm:flex-none ${
                      vue === v.cle ? "border-navy bg-navy text-white" : "border-navy/20 bg-white text-navy hover:bg-page"
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
              {vue === "type" ? (
                <SemaineType
                  key={`${semestre.id}-${classe.id}`}
                  semestre={semestre}
                  classeId={classe.id}
                  peutSaisir={peutSaisir}
                />
              ) : (
                <>
                  <div aria-live="polite">{message && <SuccessMessage>{message}</SuccessMessage>}</div>
                  <SemaineSeances
                    key={`${semestre.id}-${classe.id}`}
                    chemin={`${API_EMPLOIS_DU_TEMPS}/seances?classeId=${classe.id}`}
                    dateInitiale={dansLeSemestre ? jour : semestre.dateDebut}
                    detail={(s) => `${s.cours.code} · ${s.cours.enseignantPrenom} ${s.cours.enseignantNom}`}
                    actions={
                      peutSaisir
                        ? (s, recharger) => {
                            // La semaine affichée peut sortir du semestre choisi : une séance se modifie dans le sien.
                            const prevue = s.statut === "REPORT" && s.autre ? s.autre.date : s.date;
                            const sien = liste.find((x) => prevue >= x.dateDebut && prevue <= x.dateFin);
                            return sien ? (
                              <ActionsSeance
                                seance={s}
                                semestre={sien}
                                onChange={(m) => {
                                  setMessage(m);
                                  recharger();
                                }}
                              />
                            ) : null;
                          }
                        : undefined
                    }
                  />
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
