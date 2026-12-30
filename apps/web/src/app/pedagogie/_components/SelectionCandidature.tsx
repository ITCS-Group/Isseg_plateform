"use client";

import { useEffect, useState } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { useAuthStore } from "@/lib/auth";
import type { CampagneAdmissionDetail, CandidatureDetail } from "@/lib/types/admission-master";
import {
  API_ADMISSIONS,
  formatNote,
  MOTIF_ADMISSION_MAX,
  peutDecider,
  peutNoter,
  peutRetirer,
} from "../_lib/admission-master";
import { NotesForm } from "./NotesForm";

type Action = "recevable" | "irrecevable" | "notes" | "admettre" | "attente" | "refuser" | "retrait";

/**
 * Étapes de la sélection : recevabilité, notes, décision, désistement —
 * POST /admissions-master/candidatures/:id/{recevabilite,notes,decision,retrait}.
 * La campagne donne la moyenne exigée et les places restantes.
 */
export function SelectionCandidature({
  api,
  candidature: c,
  onDone,
  onRefresh,
  refreshing,
}: {
  api: string;
  candidature: CandidatureDetail;
  onDone: (message: string, candidature: CandidatureDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { accessToken } = useAuthStore();
  const { submitting, error, run, reset } = useSubmit();
  const [action, setAction] = useState<Action | null>(null);
  const decidable = peutDecider(c.statut);
  const {
    data: campagne,
    status,
    error: erreurCampagne,
    reload,
  } = useResource<CampagneAdmissionDetail>(
    `${API_ADMISSIONS}/campagnes/${c.campagne.id}`,
    accessToken,
    decidable,
  );

  // Une autre version rend caducs le refus affiché et l'action en cours.
  useEffect(() => {
    reset();
    setAction(null);
  }, [c.version, reset]);

  const ouverte = c.statut === "DEPOSEE" || c.statut === "IRRECEVABLE";
  if (!ouverte && !decidable && !peutRetirer(c.statut)) return null;

  function choisir(prochaine: Action | null) {
    reset();
    setAction(prochaine);
  }

  async function envoyer(chemin: string, corps: object, message: string) {
    const suivante = await run<CandidatureDetail>(`${api}/${chemin}`, "POST", { version: c.version, ...corps });
    if (suivante) onDone(message, suivante);
  }

  /** Relit aussi les places : un refus peut venir d'une admission faite entre-temps. */
  function actualiser() {
    reset();
    if (action === "admettre") setAction(null);
    onRefresh();
    if (decidable) reload();
  }

  const restantes = campagne ? campagne.places - (campagne.compteurs.ADMISE ?? 0) : 0;
  const suffisante = !!campagne && c.moyenne !== null && c.moyenne >= campagne.moyenneMinimum;
  const decision = decidable && !!campagne;

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-selection">
      <h2 id="titre-selection" className="text-base font-semibold text-navy">
        {ouverte ? "Examen du dossier" : decidable ? "Tests et décision" : "Désistement"}
      </h2>

      {decidable && !campagne && status === "loading" && <LoadingState label="Chargement des places…" />}
      {decidable && status === "error" && <ErrorState message={erreurCampagne} onRetry={reload} />}
      {decision && (
        <p className="mt-1 text-sm text-navy/70">
          {restantes > 0 ? `${restantes} place(s) libre(s) sur ${campagne.places}. ` : `Les ${campagne.places} place(s) sont prises. `}
          {c.moyenne === null
            ? `Moyenne exigée pour admettre : ${formatNote(campagne.moyenneMinimum)} sur 10.`
            : suffisante
              ? `Ce candidat a la moyenne exigée, ${formatNote(campagne.moyenneMinimum)} sur 10.`
              : `Ce candidat n'a pas la moyenne exigée, ${formatNote(campagne.moyenneMinimum)} sur 10.`}
        </p>
      )}

      {!action && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {ouverte && c.manques.length === 0 && (
            <button type="button" onClick={() => choisir("recevable")} className={PRIMARY_BUTTON_CLASS}>
              Déclarer recevable
            </button>
          )}
          {c.statut === "DEPOSEE" && (
            <button type="button" onClick={() => choisir("irrecevable")} className={DANGER_BUTTON_CLASS}>
              Déclarer irrecevable
            </button>
          )}
          {peutNoter(c.statut) && campagne && (
            <button
              type="button"
              onClick={() => choisir("notes")}
              className={c.moyenne === null ? PRIMARY_BUTTON_CLASS : SECONDARY_BUTTON_CLASS}
            >
              {c.noteEcrit === null && c.noteOral === null ? "Saisir les notes" : "Compléter ou corriger les notes"}
            </button>
          )}
          {decision && suffisante && restantes > 0 && (
            <button type="button" onClick={() => choisir("admettre")} className={PRIMARY_BUTTON_CLASS}>
              Admettre
            </button>
          )}
          {decision && suffisante && c.statut === "RECEVABLE" && (
            <button type="button" onClick={() => choisir("attente")} className={SECONDARY_BUTTON_CLASS}>
              Mettre en liste d&rsquo;attente
            </button>
          )}
          {decision && (
            <button type="button" onClick={() => choisir("refuser")} className={DANGER_BUTTON_CLASS}>
              Ne pas admettre
            </button>
          )}
          {peutRetirer(c.statut) && (
            <button type="button" onClick={() => choisir("retrait")} className={SECONDARY_BUTTON_CLASS}>
              Enregistrer un désistement
            </button>
          )}
        </div>
      )}

      {action === "recevable" && (
        <ConfirmPanel
          id="recevable"
          title="Déclarer ce dossier recevable ?"
          confirmLabel="Confirmer la recevabilité"
          pendingLabel="Envoi…"
          pending={submitting}
          tone="primary"
          onConfirm={() => envoyer("recevabilite", { recevable: true }, "Dossier recevable. Les notes peuvent être saisies.")}
          onCancel={() => choisir(null)}
        >
          Le candidat pourra passer les tests. Ses informations et ses pièces ne seront plus modifiables.
        </ConfirmPanel>
      )}
      {action === "irrecevable" && (
        <MotifForm
          key="irrecevable"
          id="motif-irrecevable"
          label="Motif"
          hint="Le dossier pourra encore être complété, puis déclaré recevable."
          max={MOTIF_ADMISSION_MAX}
          submitLabel="Déclarer irrecevable"
          pending={submitting}
          error=""
          onSubmit={(motif) => envoyer("recevabilite", { recevable: false, motif }, "Dossier déclaré irrecevable.")}
          onCancel={() => choisir(null)}
        />
      )}
      {action === "notes" && campagne && (
        <NotesForm
          candidature={c}
          poidsEcrit={campagne.poidsEcrit}
          pending={submitting}
          onSubmit={(notes) => envoyer("notes", notes, "Notes enregistrées.")}
          onCancel={() => choisir(null)}
        />
      )}
      {(action === "admettre" || action === "attente") && (
        <ConfirmPanel
          id={action}
          title={
            action === "admettre"
              ? `Admettre ${c.prenom} ${c.nom} ?`
              : `Mettre ${c.prenom} ${c.nom} en liste d'attente ?`
          }
          confirmLabel={action === "admettre" ? "Confirmer l'admission" : "Confirmer la liste d'attente"}
          pendingLabel="Envoi…"
          pending={submitting}
          tone="primary"
          onConfirm={() =>
            action === "admettre"
              ? envoyer("decision", { decision: "ADMISE" }, "Candidature admise.")
              : envoyer("decision", { decision: "LISTE_ATTENTE" }, "Candidature mise en liste d'attente.")
          }
          onCancel={() => choisir(null)}
        >
          {action === "admettre"
            ? "Cette décision ne se modifie plus. Seul un désistement libère la place. L'inscription se fait ensuite à la Scolarité."
            : "Les notes ne seront plus modifiables. Ce candidat pourra être admis si une place se libère."}
        </ConfirmPanel>
      )}
      {action === "refuser" &&
        // Même règle que l'API : pas de motif à donner quand la moyenne suffit à l'expliquer.
        (c.moyenne !== null && !suffisante ? (
          <ConfirmPanel
            id="refuser"
            title={`Ne pas admettre ${c.prenom} ${c.nom} ?`}
            confirmLabel="Confirmer la non-admission"
            pendingLabel="Envoi…"
            pending={submitting}
            tone="danger"
            onConfirm={() => envoyer("decision", { decision: "NON_ADMISE" }, "Candidature non admise.")}
            onCancel={() => choisir(null)}
          >
            Sa moyenne est inférieure à celle exigée. Cette décision ne se modifie plus.
          </ConfirmPanel>
        ) : (
          <MotifForm
            key="refuser"
            id="motif-refus"
            label="Motif de la non-admission"
            hint={
              c.moyenne === null
                ? "Obligatoire : les deux notes ne sont pas saisies. Cette décision ne se modifie plus."
                : "Obligatoire : ce candidat a la moyenne exigée. Cette décision ne se modifie plus."
            }
            max={MOTIF_ADMISSION_MAX}
            submitLabel="Confirmer la non-admission"
            pending={submitting}
            error=""
            onSubmit={(motif) => envoyer("decision", { decision: "NON_ADMISE", motif }, "Candidature non admise.")}
            onCancel={() => choisir(null)}
          />
        ))}
      {action === "retrait" && (
        <MotifForm
          key="retrait"
          id="motif-retrait"
          label="Motif du désistement"
          hint={`La candidature sera close${
            c.statut === "ADMISE" ? " et sa place libérée" : ""
          }. Cette personne pourra candidater de nouveau.`}
          max={MOTIF_ADMISSION_MAX}
          submitLabel="Enregistrer le désistement"
          pending={submitting}
          error=""
          onSubmit={(motif) => envoyer("retrait", { motif }, "Désistement enregistré.")}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction message={error} onRefresh={actualiser} refreshing={refreshing} label="Actualiser la candidature" />
    </section>
  );
}
