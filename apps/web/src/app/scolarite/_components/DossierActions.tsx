"use client";

import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import type { DossierDetail, TransitionResult } from "@/lib/types/inscriptions";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  DANGER_BUTTON_CLASS,
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

type Action = "submit" | "start-processing" | "register" | "reject";

const SUCCES: Record<Action, string> = {
  submit: "Dossier soumis.",
  "start-processing": "Dossier pris en traitement.",
  register: "Étudiant inscrit.",
  reject: "Dossier rejeté.",
};

interface DossierActionsProps {
  dossier: DossierDetail;
  /** Ce qui manque encore pour l'étape suivante ; l'API reste seule juge (règles paramétrables). */
  manques: string[];
  /** Relit le dossier : après une action, et après un refus (version périmée). */
  onChanged: (message: string) => void;
  onRefus: () => void;
}

/**
 * Transitions du dossier : soumettre, prendre en traitement, puis inscrire ou
 * rejeter. Inscrire et rejeter sont définitifs : confirmation explicite.
 */
export function DossierActions({ dossier, manques, onChanged, onRefus }: DossierActionsProps) {
  const { submitting, error, run, reset } = useSubmit();
  const [confirmation, setConfirmation] = useState<"register" | "reject" | null>(null);
  const [motif, setMotif] = useState("");

  // Un refus pour pièce ou reçu manquant n'est plus d'actualité dès que la liste change.
  const cleManques = manques.join("|");
  useEffect(() => reset(), [cleManques, reset]);

  async function executer(action: Action) {
    const resultat = await run<TransitionResult>(`/dossiers-inscription/${dossier.id}/${action}`, "POST", {
      expectedVersion: dossier.version,
      ...(action === "reject" ? { motifRejet: motif.trim() } : {}),
    });
    if (!resultat) {
      onRefus();
      return;
    }
    setConfirmation(null);
    onChanged(
      resultat.matricule ? `${SUCCES[action]} Matricule : ${resultat.matricule}.` : SUCCES[action],
    );
  }

  function demander(action: "register" | "reject") {
    reset();
    setConfirmation(action);
  }

  const { statutDossier: statut } = dossier;
  if (statut === "INSCRIT" || statut === "REJETE") return null;

  const nom = `${dossier.etudiant.prenom} ${dossier.etudiant.nom}`;

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-etape">
      <h2 id="titre-etape" className="text-base font-semibold text-navy">
        Prochaine étape
      </h2>

      {manques.length > 0 && statut !== "SOUMIS" && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm text-navy">
          <Info size={18} strokeWidth={1.75} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p>Il manque encore :</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {manques.map((m) => (
                <li key={m} className="break-words">
                  {m}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {confirmation === null && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {statut === "BROUILLON" && (
            <button type="button" onClick={() => executer("submit")} disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
              {submitting ? "Soumission…" : "Soumettre le dossier"}
            </button>
          )}
          {statut === "SOUMIS" && (
            <button
              type="button"
              onClick={() => executer("start-processing")}
              disabled={submitting}
              className={PRIMARY_BUTTON_CLASS}
            >
              {submitting ? "Prise en charge…" : "Prendre en traitement"}
            </button>
          )}
          {statut === "EN_TRAITEMENT" && (
            <>
              <button type="button" onClick={() => demander("register")} className={PRIMARY_BUTTON_CLASS}>
                Inscrire l&rsquo;étudiant
              </button>
              <button type="button" onClick={() => demander("reject")} className={DANGER_BUTTON_CLASS}>
                Rejeter le dossier
              </button>
            </>
          )}
        </div>
      )}

      {confirmation === "register" && (
        <ConfirmPanel
          id="confirmer-inscription"
          title={`Inscrire ${nom} en ${dossier.classe.libelle} pour ${dossier.annee.libelle} ?`}
          confirmLabel="Inscrire l'étudiant"
          pendingLabel="Inscription…"
          pending={submitting}
          tone="primary"
          onConfirm={() => executer("register")}
          onCancel={() => setConfirmation(null)}
        >
          {dossier.etudiant.matricule
            ? `Le matricule ${dossier.etudiant.matricule} est conservé.`
            : "Un matricule ISSEG sera attribué."}{" "}
          Cette action est définitive.
        </ConfirmPanel>
      )}

      {confirmation === "reject" && (
        <Formulaire
          onSubmit={(e) => {
            e.preventDefault();
            if (motif.trim()) executer("reject");
          }}
          className="mt-4 rounded-2xl border border-status-red/30 bg-status-red/5 p-4"
        >
          <p className="text-sm font-medium text-navy">Rejeter le dossier de {nom} ? Cette action est définitive.</p>
          <div className="mt-3">
            <Field label="Motif du rejet" htmlFor="motif-rejet" required>
              <textarea
                id="motif-rejet"
                required
                rows={3}
                maxLength={1000}
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
                disabled={submitting}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button type="submit" disabled={submitting} className={DANGER_BUTTON_CLASS}>
              {submitting ? "Rejet…" : "Rejeter le dossier"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmation(null)}
              disabled={submitting}
              className="rounded-lg border border-navy/20 bg-white px-4 py-2 text-sm font-medium text-navy hover:bg-page disabled:opacity-40"
            >
              Annuler
            </button>
          </div>
        </Formulaire>
      )}

      {error && <ErrorState message={error} />}
    </section>
  );
}
