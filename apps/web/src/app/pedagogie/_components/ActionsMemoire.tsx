"use client";

import { useEffect, useState } from "react";
import type { MemoireSuiviDetail } from "@/lib/types/memoires";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { SujetsProches } from "@/app/etudiant/_components/SujetsProches";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import {
  MOTIF_MEMOIRE_MAX,
  peutChangerEncadrement,
  peutFixerSoutenance,
  peutReformuler,
  peutSaisirResultat,
} from "../_lib/memoires";
import { EncadrementForm } from "./EncadrementForm";
import { ReformulationForm } from "./ReformulationForm";
import { ResultatForm } from "./ResultatForm";
import { SoutenanceForm } from "./SoutenanceForm";

type Action = "valider" | "refuser" | "reformulation" | "encadrement" | "soutenance" | "resultat" | "abandon";

/**
 * Actions de la gestion sur un mémoire en cours : décision sur le sujet,
 * reformulation (PUT /memoires/:id), encadrement, soutenance, résultat, constat
 * d'abandon (POST /memoires/:id/…).
 */
export function ActionsMemoire({
  memoire: m,
  onDone,
  onRefresh,
  refreshing,
}: {
  memoire: MemoireSuiviDetail;
  /** Reçoit le mémoire renvoyé par l'API après l'action. */
  onDone: (message: string, memoire: MemoireSuiviDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [action, setAction] = useState<Action | null>(null);
  const aDecider = m.statut === "PROPOSE";
  const fixable = peutFixerSoutenance(m.statut);
  const resultatOuvert = peutSaisirResultat(m);

  // Une autre version rend caducs le refus affiché et l'action en cours. Le jury
  // et le résultat déjà saisis restent, tant que le mémoire les admet encore.
  useEffect(() => {
    reset();
    setAction((a) => ((a === "soutenance" && fixable) || (a === "resultat" && resultatOuvert) ? a : null));
  }, [m.version, fixable, resultatOuvert, reset]);

  function choisir(prochaine: Action | null) {
    reset();
    setAction(prochaine);
  }

  async function envoyer(chemin: string, corps: object, message: string, methode: "POST" | "PUT" = "POST") {
    const suivant = await run<MemoireSuiviDetail>(`/memoires/${m.id}${chemin && `/${chemin}`}`, methode, {
      version: m.version,
      ...corps,
    });
    if (!suivant) return;
    setAction(null);
    onDone(message, suivant);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-actions">
      <h2 id="titre-actions" className="text-base font-semibold text-navy">
        {aDecider ? "Votre décision" : "Gérer le mémoire"}
      </h2>

      {aDecider && (
        <div className="mt-3">
          <SujetsProches
            sujet={m.sujet}
            valide
            sujetActuel={m.sujet}
            note="C'est un signalement : à vous de juger si le sujet peut être retenu."
          />
        </div>
      )}

      {!action && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {aDecider ? (
            <>
              <button type="button" onClick={() => choisir("valider")} className={PRIMARY_BUTTON_CLASS}>
                Valider le sujet
              </button>
              <button type="button" onClick={() => choisir("refuser")} className={DANGER_BUTTON_CLASS}>
                Refuser le sujet
              </button>
            </>
          ) : (
            <>
              {resultatOuvert && (
                <button type="button" onClick={() => choisir("resultat")} className={PRIMARY_BUTTON_CLASS}>
                  Enregistrer le résultat
                </button>
              )}
              {fixable && (
                <button
                  type="button"
                  onClick={() => choisir("soutenance")}
                  className={m.statut === "AUTORISE" ? PRIMARY_BUTTON_CLASS : SECONDARY_BUTTON_CLASS}
                >
                  {m.statut === "AUTORISE" ? "Fixer la soutenance" : "Refixer la soutenance"}
                </button>
              )}
              {peutReformuler(m.statut) && (
                <button type="button" onClick={() => choisir("reformulation")} className={SECONDARY_BUTTON_CLASS}>
                  Reformuler le sujet
                </button>
              )}
              {peutChangerEncadrement(m.statut) && (
                <button type="button" onClick={() => choisir("encadrement")} className={SECONDARY_BUTTON_CLASS}>
                  Changer l&rsquo;encadrement
                </button>
              )}
              <button type="button" onClick={() => choisir("abandon")} className={DANGER_BUTTON_CLASS}>
                Constater l&rsquo;abandon
              </button>
            </>
          )}
        </div>
      )}

      {action === "valider" && (
        <EncadrementForm
          hint={
            m.encadrantSouhaite
              ? `Désignez l'encadrant. L'étudiant souhaite : ${m.encadrantSouhaite}. Tous deux seront prévenus.`
              : "Désignez l'encadrant. L'étudiant et lui seront prévenus."
          }
          submitLabel="Confirmer la validation"
          pending={submitting}
          onSubmit={(e) => envoyer("decision-sujet", { decision: "VALIDE", ...e }, "Sujet validé, encadrant désigné.")}
          onCancel={() => choisir(null)}
        />
      )}
      {action === "refuser" && (
        <MotifForm
          key="refuser"
          id="motif-refus"
          label="Motif du refus"
          hint="L'étudiant lira ce motif. Le refus est définitif : il pourra proposer un autre sujet."
          max={MOTIF_MEMOIRE_MAX}
          submitLabel="Confirmer le refus"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) =>
            envoyer("decision-sujet", { decision: "REFUSE", motif }, "Sujet refusé. L'étudiant est prévenu.")
          }
          onCancel={() => choisir(null)}
        />
      )}
      {action === "reformulation" && (
        <ReformulationForm
          memoire={m}
          pending={submitting}
          onSubmit={(r) => envoyer("", r, "Sujet reformulé. L'étudiant et l'encadrant sont prévenus.", "PUT")}
          onCancel={() => choisir(null)}
        />
      )}
      {action === "encadrement" && (
        <EncadrementForm
          encadrant={m.encadrant}
          coEncadrant={m.coEncadrant ?? ""}
          avecMotif
          hint="L'étudiant et les encadrants, ancien et nouveau, seront prévenus."
          submitLabel="Confirmer le changement"
          pending={submitting}
          onSubmit={(e) => envoyer("encadrement", e, "Encadrement modifié.")}
          onCancel={() => choisir(null)}
        />
      )}
      {action === "soutenance" && (
        <SoutenanceForm
          memoire={m}
          pending={submitting}
          onSubmit={(s) => envoyer("soutenance", s, "Soutenance fixée. Les personnes concernées sont prévenues.")}
          onCancel={() => choisir(null)}
        />
      )}
      {action === "resultat" && (
        <ResultatForm
          memoireId={m.id}
          pending={submitting}
          onSubmit={(r) => envoyer("resultat", r, "Résultat enregistré. L'étudiant et l'encadrant sont prévenus.")}
          onCancel={() => choisir(null)}
        />
      )}
      {action === "abandon" && (
        <MotifForm
          key="abandon"
          id="motif-abandon"
          label="Motif de l'abandon"
          hint="L'étudiant et l'encadrant liront ce motif. L'abandon est définitif et le sujet redevient disponible."
          max={MOTIF_MEMOIRE_MAX}
          submitLabel="Confirmer l'abandon"
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => envoyer("abandon", { motif }, "Abandon enregistré.")}
          onCancel={() => choisir(null)}
        />
      )}

      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser le mémoire" />
    </section>
  );
}
