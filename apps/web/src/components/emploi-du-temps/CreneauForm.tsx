"use client";

import { useState } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import {
  API_EMPLOIS_DU_TEMPS,
  erreurHoraire,
  JOURS,
  type CoursPlacable,
  type Creneau,
} from "@/components/emploi-du-temps/emploi-du-temps";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { useAuthStore } from "@/lib/auth";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { HoraireFields, horaireDe } from "./HoraireFields";

/**
 * Place un cours dans la semaine type — POST /emplois-du-temps/creneaux — ou
 * change sa place — PUT /creneaux/:id, avec la version lue. Salle, enseignant
 * ou classe déjà pris : l'API refuse en nommant le cours en conflit.
 */
export function CreneauForm({
  semestreId,
  classeId,
  creneau,
  onDone,
  onCancel,
}: {
  semestreId: string;
  classeId: string;
  /** Absent à la création. */
  creneau?: Creneau;
  onDone: (creneau: Creneau) => void;
  onCancel: () => void;
}) {
  const { accessToken } = useAuthStore();
  const { submitting, error, run, reset } = useSubmit();
  const cours = usePaginatedFetch<CoursPlacable>(`${API_EMPLOIS_DU_TEMPS}/cours`, {
    token: accessToken,
    limit: 100,
    params: { classeId },
    enabled: !!accessToken && !creneau,
  });
  const [coursClasseId, setCoursClasseId] = useState(creneau?.cours.coursClasseId ?? "");
  const [jour, setJour] = useState(creneau ? String(creneau.jour) : "");
  const [horaire, setHoraire] = useState(() => horaireDe(creneau));
  const [erreur, setErreur] = useState("");
  const id = creneau ? `creneau-${creneau.id}` : "creneau-nouveau";

  async function enregistrer() {
    if (submitting) return;
    reset();
    const invalide = erreurHoraire(horaire.heureDebut, horaire.heureFin);
    setErreur(invalide);
    if (invalide) return;
    const place = {
      jour: Number(jour),
      heureDebut: horaire.heureDebut,
      heureFin: horaire.heureFin,
      localId: horaire.local?.id ?? null,
    };
    const resultat = creneau
      ? await run<Creneau>(`${API_EMPLOIS_DU_TEMPS}/creneaux/${creneau.id}`, "PUT", {
          ...place,
          version: creneau.version,
        })
      : await run<Creneau>(`${API_EMPLOIS_DU_TEMPS}/creneaux`, "POST", { ...place, semestreId, coursClasseId });
    if (resultat) onDone(resultat);
  }

  const aucunCours = cours.status === "ready" && cours.data?.length === 0;

  return (
    <Formulaire
      onSubmit={() => void enregistrer()}
      aria-label={creneau ? `Modifier ${creneau.cours.titre}` : "Placer un cours"}
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4"
    >
      <h2 className="break-words text-sm font-semibold text-navy">
        {creneau ? `Modifier « ${creneau.cours.titre} »` : "Placer un cours"}
      </h2>
      <p className="mt-1 text-sm text-navy/60">
        Le cours a lieu chaque semaine du semestre à cette place. Pour changer une seule date, utilisez « Séances ».
      </p>
      <fieldset disabled={submitting} className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {!creneau && (
          <div className="min-w-0 sm:col-span-2">
            <Field label="Cours" htmlFor={`${id}-cours`} required>
              <select
                id={`${id}-cours`}
                required
                value={coursClasseId}
                onChange={(e) => setCoursClasseId(e.target.value)}
                disabled={!cours.data?.length}
                className={INPUT_CLASS}
              >
                <option value="">
                  {cours.status === "loading" ? "Chargement…" : aucunCours ? "Aucun cours à placer" : "Choisir un cours"}
                </option>
                {cours.data?.map((c) => (
                  <option key={c.coursClasseId} value={c.coursClasseId}>
                    {c.titre} ({c.code}), {c.enseignantPrenom} {c.enseignantNom}
                  </option>
                ))}
              </select>
            </Field>
            {aucunCours && (
              <p className="mt-1 text-sm text-navy/60">
                Aucun cours n&rsquo;est rattaché à cette classe. Un cours se rattache à ses classes depuis sa fiche, dans
                l&rsquo;espace pédagogique.
              </p>
            )}
            {cours.status === "error" && (
              <p className="mt-1 text-sm text-status-red" role="alert">
                {cours.error}{" "}
                <button type="button" onClick={cours.refetch} className="font-medium underline">
                  Réessayer
                </button>
              </p>
            )}
          </div>
        )}
        <div className="min-w-0 sm:col-span-2">
          <Field label="Jour" htmlFor={`${id}-jour`} required>
            <select
              id={`${id}-jour`}
              required
              value={jour}
              onChange={(e) => setJour(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="">Choisir un jour</option>
              {JOURS.map((nom, i) => (
                <option key={nom} value={i + 1}>
                  {nom}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <HoraireFields id={id} value={horaire} onChange={setHoraire} disabled={submitting} />
      </fieldset>
      <FormFooter
        validationError={erreur}
        apiError={error}
        submitting={submitting}
        submitLabel={creneau ? "Enregistrer" : "Placer le cours"}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
