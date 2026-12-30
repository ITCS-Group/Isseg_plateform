"use client";

import { useState } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import {
  API_EMPLOIS_DU_TEMPS,
  dateLongue,
  erreurHoraire,
  type Seance,
  type Semestre,
} from "@/components/emploi-du-temps/emploi-du-temps";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { HoraireFields, horaireDe } from "./HoraireFields";

const MOTIF_MAX = 500;

/**
 * Annuler, déplacer ou rétablir une séance précise. L'enseignant et les
 * étudiants de la classe sont prévenus, sauf pour une séance passée.
 */
export function ActionsSeance({
  seance,
  semestre,
  onChange,
}: {
  seance: Seance;
  semestre: Semestre;
  onChange: (message: string) => void;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [action, setAction] = useState<"" | "annuler" | "deplacer">("");
  const [motif, setMotif] = useState("");
  const [nouvelleDate, setNouvelleDate] = useState("");
  const [horaire, setHoraire] = useState(() => horaireDe(seance));
  const [erreur, setErreur] = useState("");

  // Un report se désigne par la date prévue à l'origine.
  const date = seance.statut === "REPORT" && seance.autre ? seance.autre.date : seance.date;
  const base = `${API_EMPLOIS_DU_TEMPS}/creneaux/${seance.creneauId}`;
  const id = `seance-${seance.creneauId}-${date}`;
  const quoi = `« ${seance.cours.titre} » du ${dateLongue(date)}`;

  async function envoyer() {
    if (submitting) return;
    reset();
    if (action === "annuler") {
      if ((await run(`${base}/annulations`, "POST", { date, motif: motif.trim() })) !== null) {
        onChange(`${quoi} : séance annulée.`);
      }
      return;
    }
    const invalide = erreurHoraire(horaire.heureDebut, horaire.heureFin);
    setErreur(invalide);
    if (invalide) return;
    const corps = {
      date,
      nouvelleDate,
      heureDebut: horaire.heureDebut,
      heureFin: horaire.heureFin,
      localId: horaire.local?.id ?? null,
      motif: motif.trim(),
    };
    if ((await run(`${base}/deplacements`, "POST", corps)) !== null) {
      onChange(`${quoi} : séance déplacée au ${dateLongue(nouvelleDate)}.`);
    }
  }

  async function retablir() {
    if (submitting) return;
    if ((await run(`${base}/exceptions/${date}`, "DELETE")) !== null) onChange(`${quoi} : séance rétablie.`);
  }

  function ouvrir(choix: typeof action) {
    reset();
    setErreur("");
    setAction(choix);
  }

  if (seance.statut !== "PREVUE") {
    return (
      <>
        <button
          type="button"
          onClick={() => void retablir()}
          disabled={submitting}
          aria-label={`Rétablir ${quoi}`}
          className={`${SECONDARY_BUTTON_CLASS} mt-2 w-full sm:w-auto`}
        >
          {submitting ? "Rétablissement…" : "Rétablir à la place prévue"}
        </button>
        {error && <ErrorState message={error} />}
      </>
    );
  }

  if (!action) {
    return (
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => ouvrir("deplacer")}
          aria-label={`Déplacer ${quoi}`}
          className={`${SECONDARY_BUTTON_CLASS} flex-1 sm:flex-none`}
        >
          Déplacer
        </button>
        <button
          type="button"
          onClick={() => ouvrir("annuler")}
          aria-label={`Annuler ${quoi}`}
          className={`${SECONDARY_BUTTON_CLASS} flex-1 sm:flex-none`}
        >
          Annuler la séance
        </button>
      </div>
    );
  }

  return (
    <Formulaire
      onSubmit={() => void envoyer()}
      aria-label={`${action === "annuler" ? "Annuler" : "Déplacer"} ${quoi}`}
      className="mt-3 rounded-xl border border-navy/10 bg-page p-3"
    >
      <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {action === "deplacer" && (
          <>
            <div className="min-w-0 sm:col-span-2">
              <Field label="Nouvelle date" htmlFor={`${id}-date`} hint="Dans le même semestre." required>
                <input
                  id={`${id}-date`}
                  type="date"
                  required
                  min={semestre.dateDebut}
                  max={semestre.dateFin}
                  value={nouvelleDate}
                  onChange={(e) => setNouvelleDate(e.target.value)}
                  className={INPUT_CLASS}
                />
              </Field>
            </div>
            <HoraireFields id={id} value={horaire} onChange={setHoraire} disabled={submitting} />
          </>
        )}
        <div className="min-w-0 sm:col-span-2">
          <Field
            label="Motif"
            htmlFor={`${id}-motif`}
            hint="Lu par l'enseignant et les étudiants de la classe."
            required
          >
            <textarea
              id={`${id}-motif`}
              required
              rows={2}
              maxLength={MOTIF_MAX}
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
      </fieldset>
      <FormFooter
        validationError={erreur}
        apiError={error}
        submitting={submitting}
        submitLabel={action === "annuler" ? "Confirmer l'annulation" : "Déplacer la séance"}
        onCancel={() => ouvrir("")}
      />
    </Formulaire>
  );
}
