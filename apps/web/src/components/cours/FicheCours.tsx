"use client";

import { useState } from "react";
import { useAuthStore } from "@/lib/auth";
import type { ContenuCours, DetailCours } from "@/lib/types/cours";
import { FicheHeader } from "@/app/admin/referentiels/_components/FicheHeader";
import { changedFields, formatDateTime } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { StatusBadge, SuccessMessage } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { ClassesDuCours } from "./ClassesDuCours";
import { badgeCours, ROLE_VALIDATION_COURS, STATUT_COURS_LABELS, SUITE_COURS } from "./cours";
import { CoursForm } from "./CoursForm";
import { DecisionCours } from "./DecisionCours";

const CARTE = "mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6";

/** Fiche d'un cours : contenu, décisions, classes — GET /cours-scenarises/:id. */
export function FicheCours({ id, base, choixTitulaire = false }: { id: string; base: string; choixTitulaire?: boolean }) {
  const { user, accessToken } = useAuthStore();
  const valide = !!user?.roles.includes(ROLE_VALIDATION_COURS);
  const chemin = `/cours-scenarises/${encodeURIComponent(id)}`;
  const { data: cours, status, error, reload, setData } = useResource<DetailCours>(chemin, accessToken);
  const { submitting, error: refus, run, reset } = useSubmit();
  const [edition, setEdition] = useState(false);
  const [message, setMessage] = useState("");

  function terminer(texte: string, maj: DetailCours) {
    setData(maj);
    setEdition(false);
    setMessage(texte);
  }

  function annuler() {
    // Un refus peut venir d'une modification par quelqu'un d'autre : la fiche est relue.
    if (refus) void reload();
    reset();
    setEdition(false);
  }

  async function enregistrer(contenu: ContenuCours) {
    if (!cours) return;
    const { codeCours, titre, description, objectifsPedagogiques, enseignant } = cours;
    const avant = { codeCours, titre, description, objectifsPedagogiques, enseignantId: enseignant.id };
    if (Object.keys(changedFields<ContenuCours>(avant, contenu)).length === 0) return annuler();
    const maj = await run<DetailCours>(chemin, "PUT", { ...contenu, version: cours.version });
    if (maj) terminer("Modifications enregistrées. Le cours attend la validation de la DGA Études.", maj);
  }

  return (
    <div>
      <BackLink href={base} label="Retour aux cours" />
      {/* Une relecture garde la fiche à l'écran : la décision en cours de saisie n'est pas perdue. */}
      {status === "loading" && !cours && <LoadingState label="Chargement du cours…" />}
      {status === "error" && <ErrorState message={error} onRetry={reload} />}
      {cours && status !== "error" && (
        <>
          <FicheHeader
            title={cours.titre}
            subtitle={`${cours.codeCours} · ${cours.enseignant.prenom} ${cours.enseignant.nom}`}
            badges={<StatusBadge {...badgeCours(cours.statutValidation, valide)} />}
            editing={edition || !cours.modifiable}
            onEdit={() => {
              reset();
              setMessage("");
              setEdition(true);
            }}
          />
          {message && <SuccessMessage>{message}</SuccessMessage>}

          {edition ? (
            <CoursForm
              key={cours.version}
              initial={cours}
              choixTitulaire={choixTitulaire}
              submitLabel="Enregistrer les modifications"
              submitting={submitting}
              apiError={refus}
              onSubmit={(contenu) => void enregistrer(contenu)}
              onCancel={annuler}
            />
          ) : (
            <>
              <p className="mt-3 text-sm text-navy/70">{SUITE_COURS[cours.statutValidation]}</p>

              <section aria-labelledby="titre-contenu" className={CARTE}>
                <h2 id="titre-contenu" className="text-base font-semibold text-navy">
                  Description
                </h2>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-navy/80">{cours.description}</p>
                <h2 className="mt-5 text-base font-semibold text-navy">Objectifs pédagogiques</h2>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-navy/80">
                  {cours.objectifsPedagogiques}
                </p>
              </section>

              {cours.decisions.length > 0 && (
                <section aria-labelledby="titre-decisions" className={CARTE}>
                  <h2 id="titre-decisions" className="text-base font-semibold text-navy">
                    Décisions de la DGA Études
                  </h2>
                  <ol className="mt-3 space-y-3">
                    {cours.decisions.map((d) => (
                      <li key={d.dateDecision} className="border-l-2 border-navy/10 pl-3 text-sm">
                        <p className="font-medium text-navy">{STATUT_COURS_LABELS[d.decision]}</p>
                        <p className="break-words text-xs text-navy/60">
                          {formatDateTime(d.dateDecision)} · {d.decideurPrenom} {d.decideurNom}
                        </p>
                        {d.motif && <p className="mt-1 whitespace-pre-wrap break-words text-navy/80">{d.motif}</p>}
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {cours.decidable && (
                <DecisionCours
                  cours={cours}
                  onDone={terminer}
                  onRefresh={() => void reload()}
                  refreshing={status === "loading"}
                />
              )}

              {(cours.statutValidation === "APPROUVE" || cours.nombreClasses > 0) && <ClassesDuCours cours={cours} />}
            </>
          )}
        </>
      )}
    </div>
  );
}
