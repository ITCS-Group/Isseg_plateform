"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Reprise } from "@/lib/types/abandons";
import type { InstanceCircuit } from "@/lib/types/conges-scolarite";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { DecisionCircuitForm } from "@/app/scolarite/_components/DecisionCircuitForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { COMMENTAIRE_DECISION_MAX, MOTIF_ANNULATION_MAX } from "@/app/scolarite/_lib/conges";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface RepriseActionsProps {
  reprise: Reprise;
  user: { id: string; roles: string[] };
  /** Après une action acceptée : la fiche est relue. */
  onDone: (message: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
}

/** Étape en cours d'une demande de reprise : ce qu'elle attend, et l'action du compte s'il en est chargé. */
export function RepriseActions({ reprise: r, user, onDone, onRefresh, refreshing }: RepriseActionsProps) {
  const [retrait, setRetrait] = useState(false);
  const etape = r.etapeCourante;

  // Une autre version de la demande rend caduc le retrait en cours de saisie.
  useEffect(() => setRetrait(false), [r.version]);

  if (r.statut !== "EN_COURS" || !etape) return null;

  const deposant = r.initiateurId === user.id;
  // L'API vérifie en plus la section ou le département des chefs.
  const charge = etape.roles.some((role) => user.roles.includes(role));
  const juge = etape.nature === "DECISION" && deposant;
  const communs = { onRefresh, refreshing };

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-etape">
      <h2 id="titre-etape" className="text-base font-semibold text-navy">
        Étape en cours
      </h2>
      <p className="mt-1 text-sm text-navy/70">
        {etape.libelle}
        {r.echeance && `, attendue avant le ${formatDate(r.echeance)}`}.
        {r.enRetard && <span className="font-medium text-status-red"> Cette étape est en retard.</span>}
      </p>

      {charge && juge && (
        <p className="mt-3 text-sm text-navy/60">
          Vous avez déposé cette demande : une autre personne doit prendre la décision.
        </p>
      )}
      {charge && !juge && !retrait && etape.nature === "TRAITEMENT" && (
        <TraitementForm key={etape.code} reprise={r} onDone={() => onDone("Étape enregistrée.")} {...communs} />
      )}
      {charge && !juge && !retrait && etape.nature !== "TRAITEMENT" && (
        <DecisionCircuitForm
          key={etape.code}
          instance={r}
          label={etape.nature === "AVIS" ? "Votre avis" : "Votre décision"}
          choix={etape.nature === "AVIS" ? ["FAVORABLE", "DEFAVORABLE"] : ["ACCORDE", "REFUSE"]}
          hint={
            etape.nature === "AVIS"
              ? "lu par les services qui traitent la demande ensuite."
              : "lu par la personne qui a déposé la demande, l'étudiant ou un agent."
          }
          submitLabel={etape.nature === "AVIS" ? "Transmettre l'avis" : "Enregistrer la décision"}
          onDone={(_suite: InstanceCircuit) =>
            onDone(etape.nature === "AVIS" ? "Avis transmis." : "Décision enregistrée.")
          }
          {...communs}
        />
      )}

      {/* Une fois la décision prise, elle suit son cours : plus de retrait proposé. */}
      {deposant && !r.issue && (
        <div className="mt-4 border-t border-navy/10 pt-1">
          {retrait ? (
            <Retrait
              reprise={r}
              onDone={() => onDone("Demande retirée.")}
              onCancel={() => setRetrait(false)}
              {...communs}
            />
          ) : (
            <button
              type="button"
              onClick={() => setRetrait(true)}
              className={`${DANGER_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
            >
              Retirer la demande
            </button>
          )}
        </div>
      )}
    </section>
  );
}

interface ActionProps {
  reprise: Reprise;
  onDone: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}

/** Étape sans avis ni décision : enregistrement, transmission, exécution. */
function TraitementForm({ reprise: r, onDone, onRefresh, refreshing }: ActionProps) {
  const { submitting, error, run, reset } = useSubmit();
  const [commentaire, setCommentaire] = useState("");
  // La dernière étape applique la décision à l'inscription de l'étudiant.
  const derniere = r.etapeCourante?.code === r.etapes[r.etapes.length - 1]?.code;
  const reactive = derniere && r.issue === "ACCORDE";

  useEffect(() => reset(), [r.version, reset]);

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    const suite = await run<Reprise>(`/circuits/instances/${r.id}/decisions`, "POST", {
      version: r.version,
      decision: "FAIT",
      ...(commentaire.trim() && { commentaire: commentaire.trim() }),
    });
    if (suite) onDone();
  }

  return (
    <Formulaire onSubmit={(e) => void envoyer(e)} className="mt-3">
      {derniere && (
        <p className="mb-3 text-sm text-navy/70">
          {reactive
            ? "La reprise est accordée. En validant cette étape, l'inscription de l'étudiant redevient active."
            : "La reprise est refusée. En validant cette étape, la demande est close et l'inscription reste inactive."}
        </p>
      )}
      <Field label="Commentaire" htmlFor="commentaire-etape" hint="Facultatif, lu par les services du circuit.">
        <textarea
          id="commentaire-etape"
          rows={3}
          maxLength={COMMENTAIRE_DECISION_MAX}
          value={commentaire}
          onChange={(e) => setCommentaire(e.target.value)}
          disabled={submitting}
          className={INPUT_CLASS}
        />
      </Field>
      <button type="submit" disabled={submitting} className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}>
        {submitting ? "Envoi…" : reactive ? "Réactiver l'inscription" : derniere ? "Clore la demande" : "Marquer l'étape comme faite"}
      </button>
      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} />
    </Formulaire>
  );
}

/** Retrait par le compte qui a déposé la demande — POST /circuits/instances/:id/annulation. */
function Retrait({ reprise: r, onDone, onCancel, onRefresh, refreshing }: ActionProps & { onCancel: () => void }) {
  const { submitting, error, run } = useSubmit();

  async function retirer(motif: string) {
    const suite = await run(`/circuits/instances/${r.id}/annulation`, "POST", { version: r.version, motif });
    if (suite) onDone();
  }

  return (
    <>
      <MotifForm
        id="motif-retrait"
        label="Motif du retrait"
        hint="La demande s'arrête. Une nouvelle demande restera possible."
        max={MOTIF_ANNULATION_MAX}
        submitLabel="Confirmer le retrait"
        cancelLabel="Revenir"
        pending={submitting}
        error=""
        onSubmit={(motif) => void retirer(motif)}
        onCancel={onCancel}
      />
      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} />
    </>
  );
}
