"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { AnneeCoursClasse, CoursClasse, Epreuve } from "@/lib/types/feuille-notes";
import type { LotNotes } from "@/lib/types/lots-notes";
import type { SessionNotes } from "@/lib/types/notes-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { LienMoodle } from "@/components/moodle/LienMoodle";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import {
  Field,
  INPUT_CLASS,
  LinkButton,
  PRIMARY_BUTTON_CLASS,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { SESSION_LABELS } from "@/app/etudiant/_lib/notes";
import { ETAPE_NOTES_LABELS, PAGE_LOTS_ENSEIGNANT } from "@/app/pedagogie/_lib/lots-notes";
import { AjoutEpreuve } from "../../_components/AjoutEpreuve";
import { FeuilleNotes } from "../../_components/FeuilleNotes";
import { SuppressionEpreuve } from "../../_components/SuppressionEpreuve";
import { epreuvesDeSession } from "../../_lib/saisie";

/** Saisie des notes d'une année et d'une session, puis constitution du lot à soumettre. */
function Saisie({ coursClasseId, annees }: { coursClasseId: string; annees: AnneeCoursClasse[] }) {
  const { accessToken } = useAuthStore();
  const router = useRouter();
  const url = useSearchParams();
  const [anneeId, setAnneeId] = useState(
    () => (annees.find((a) => a.id === url.get("annee")) ?? annees.find((a) => a.estActive) ?? annees[0]).id,
  );
  const [session, setSession] = useState<SessionNotes>(url.get("session") === "RATTRAPAGE" ? "RATTRAPAGE" : "NORMALE");
  const [choix, setChoix] = useState("");
  /** Dernière épreuve supprimée : écartée sans attendre la liste relue. */
  const [supprimee, setSupprimee] = useState<{ id: string; label: string } | null>(null);
  const [enCours, setEnCours] = useState(false);

  const lots = usePaginatedFetch<LotNotes>("/lots-notes", {
    token: accessToken,
    limit: 1,
    params: { coursClasseId, anneeId, session },
    enabled: !!accessToken,
  });
  const epreuves = usePaginatedFetch<Epreuve>("/epreuves", {
    token: accessToken,
    limit: 100,
    params: { coursClasseId },
    enabled: !!accessToken,
  });
  const creation = useSubmit();

  const lot = lots.data?.[0];
  const verrouille = !!lot && lot.etapeCourante !== "SAISIE_ENSEIGNANT";
  const restantes = (epreuves.data ?? []).filter((e) => e.id !== supprimee?.id);
  const liste = epreuvesDeSession(restantes, session);
  const epreuve = liste.find((e) => e.id === choix) ?? liste[0];
  const epreuveId = epreuve?.id;

  async function preparer() {
    const cree = await creation.run<LotNotes>("/lots-notes", "POST", { coursClasseId, anneeId, session });
    if (cree) router.push(`${PAGE_LOTS_ENSEIGNANT}/${cree.id}`);
  }

  return (
    <>
      <div className="mt-6 grid grid-cols-1 gap-4 rounded-2xl border border-navy/10 bg-white p-4 md:grid-cols-2">
        <Field label="Année universitaire" htmlFor="annee">
          <select
            id="annee"
            value={anneeId}
            disabled={enCours}
            onChange={(e) => {
              creation.reset();
              setAnneeId(e.target.value);
            }}
            className={INPUT_CLASS}
          >
            {annees.map((a) => (
              <option key={a.id} value={a.id}>
                {a.libelle}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Session" htmlFor="session">
          <select
            id="session"
            value={session}
            disabled={enCours}
            onChange={(e) => {
              creation.reset();
              setSession(e.target.value as SessionNotes);
            }}
            className={INPUT_CLASS}
          >
            {(Object.keys(SESSION_LABELS) as SessionNotes[]).map((s) => (
              <option key={s} value={s}>
                {SESSION_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {(lots.status === "loading" || (epreuves.status === "loading" && !epreuves.data)) && (
        <LoadingState label="Chargement des notes…" />
      )}
      {lots.status === "error" && <ErrorState message={lots.error} onRetry={lots.refetch} />}
      {epreuves.status === "error" && <ErrorState message={epreuves.error} onRetry={epreuves.refetch} />}

      {lots.status === "ready" && epreuves.data && (
        <>
          <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-saisie">
            <h2 id="titre-saisie" className="text-base font-semibold text-navy">
              {verrouille ? "Notes" : "Saisie des notes"}
            </h2>
            {verrouille && (
              <p className="mt-1 text-sm text-navy/60">
                Ces notes sont dans le circuit de validation et ne se modifient plus ici.
              </p>
            )}
            <div className="mt-3 flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
              {liste.length > 0 && (
                <div className="min-w-0 md:w-64">
                  <Field label="Épreuve" htmlFor="epreuve">
                    <select
                      id="epreuve"
                      value={epreuveId}
                      disabled={enCours}
                      onChange={(e) => setChoix(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      {liste.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}
              {!verrouille && (
                <AjoutEpreuve
                  key={session}
                  coursClasseId={coursClasseId}
                  session={session}
                  disabled={enCours}
                  onAjoutee={(e) => {
                    setChoix(e.id);
                    epreuves.refetch();
                  }}
                />
              )}
              {!verrouille && epreuve && (
                <SuppressionEpreuve
                  key={epreuve.id}
                  epreuve={epreuve}
                  disabled={enCours}
                  onSupprimee={() => {
                    setSupprimee(epreuve);
                    setChoix("");
                    epreuves.refetch();
                  }}
                  onActualiser={epreuves.refetch}
                />
              )}
            </div>
            <div aria-live="polite">
              {supprimee && !choix && <SuccessMessage>Épreuve « {supprimee.label} » supprimée.</SuccessMessage>}
            </div>
            {epreuveId ? (
              <FeuilleNotes
                key={`${epreuveId}-${anneeId}`}
                coursClasseId={coursClasseId}
                anneeId={anneeId}
                epreuveId={epreuveId}
                verrouille={verrouille}
                onSaisieEnCours={setEnCours}
              />
            ) : (
              <EmptyState message="Aucune épreuve pour cette session. Ajoutez-en une pour saisir des notes." />
            )}
          </section>

          <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-suivi">
            <h2 id="titre-suivi" className="text-base font-semibold text-navy">
              Soumission
            </h2>
            {lot ? (
              <>
                <p className="mb-3 mt-1 text-sm text-navy/60">Étape en cours : {ETAPE_NOTES_LABELS[lot.etapeCourante]}.</p>
                <LinkButton href={`${PAGE_LOTS_ENSEIGNANT}/${lot.id}`}>
                  {verrouille ? "Voir le suivi" : "Relire et soumettre"}
                </LinkButton>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm text-navy/60">
                  Quand toutes les notes de la session sont saisies, relisez-les ensemble avant de les soumettre. Rien
                  n&rsquo;est encore envoyé aux étudiants.
                </p>
                <button
                  type="button"
                  onClick={preparer}
                  disabled={creation.submitting || enCours || liste.length === 0}
                  className={`${PRIMARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
                >
                  {creation.submitting ? "Préparation…" : "Relire et soumettre"}
                </button>
                {creation.error && <ErrorState message={creation.error} onRetry={lots.refetch} />}
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}

function CoursPage({ id }: { id: string }) {
  const { accessToken } = useAuthStore();
  const cours = useResource<CoursClasse>(`/cours-classes/${encodeURIComponent(id)}`, accessToken);
  const annees = usePaginatedFetch<AnneeCoursClasse>(`/cours-classes/${encodeURIComponent(id)}/annees`, {
    token: accessToken,
    limit: 100,
    enabled: !!accessToken,
  });
  const erreur = cours.status === "error" ? cours.error : annees.status === "error" ? annees.error : "";

  return (
    <div>
      <BackLink href="/enseignant" label="Retour à mes cours" />
      {erreur ? (
        <ErrorState
          message={erreur}
          onRetry={() => {
            cours.reload();
            annees.refetch();
          }}
        />
      ) : !cours.data || !annees.data ? (
        <LoadingState label="Chargement du cours…" />
      ) : (
        <>
          <div className="mt-3">
            <PageHeader
              title={cours.data.coursTitre}
              description={`${cours.data.coursCode}, ${cours.data.classeLibelle}`}
              action={<LienMoodle coursClasseId={cours.data.id} />}
            />
          </div>
          {annees.data.length > 0 ? (
            <Saisie coursClasseId={cours.data.id} annees={annees.data} />
          ) : (
            <EmptyState message="Aucun étudiant n'est inscrit dans cette classe." />
          )}
        </>
      )}
    </div>
  );
}

export default function CoursEnseignantPage({ params }: { params: { id: string } }) {
  // useSearchParams impose une frontière Suspense au rendu statique.
  return (
    <Suspense fallback={<LoadingState label="Chargement du cours…" />}>
      <CoursPage id={params.id} />
    </Suspense>
  );
}
