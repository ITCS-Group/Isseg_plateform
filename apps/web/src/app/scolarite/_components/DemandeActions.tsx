"use client";

import { useEffect, useState, type FormEvent } from "react";
import { RefreshCw } from "lucide-react";
import type { DemandeScolariteDetail } from "@/lib/types/documents-scolarite";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  DANGER_BUTTON_CLASS,
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { etapeDemande, type EtapeDemande } from "../_lib/documents";
import { aujourdhui } from "../_lib/inscriptions";

type Action = "conformite" | "paiement" | "generation" | "delivrance" | "rejet" | "annulation";

const SUCCES: Record<Action, string> = {
  conformite: "Demande déclarée conforme.",
  paiement: "Reçu de paiement constaté.",
  generation: "Édition du document lancée.",
  delivrance: "Remise du document enregistrée.",
  rejet: "Demande rejetée.",
  annulation: "Document annulé : il n'est plus valide.",
};

/** Limites de l'API : complement et motifs, remisA, montant. */
const TEXTE_MAX = 500;
const REMIS_A_MAX = 200;
const MONTANT_MAX = 100_000_000;

const CONSIGNES: Partial<Record<EtapeDemande, string>> = {
  EXAMEN: "Vérifiez que l'étudiant a droit à ce document pour l'année demandée.",
  PAIEMENT: "Recopiez le reçu présenté par l'étudiant. Un reçu ne sert qu'à une seule demande.",
  EDITION:
    "L'édition attribue un numéro officiel. La demande ne pourra plus être rejetée, seulement annulée avec un motif.",
  REEDITION: "Le document précédent ne fait plus foi. Une nouvelle édition lui donnera un nouveau numéro.",
  PDF_EN_COURS: "Le PDF se prépare. Actualisez dans un instant pour le télécharger et le remettre.",
  PDF_EN_ECHEC: "Le PDF n'a pas pu être produit. Demandez à l'administrateur de relancer l'édition de ce document.",
  REMISE: "Imprimez le document, remettez-le, puis notez à qui.",
};

interface DemandeActionsProps {
  demande: DemandeScolariteDetail;
  /** Reçoit la demande renvoyée par l'API après une action réussie. */
  onDone: (message: string, demande: DemandeScolariteDetail) => void;
  /** Relit la demande : état du PDF, ou modification par un autre agent. */
  onRefresh: () => void;
  refreshing: boolean;
}

/**
 * Instruction d'une demande : une étape à la fois, dans l'ordre imposé par
 * l'API. Un refus laisse la saisie en place ; l'agent actualise lui-même s'il
 * vient d'une modification concurrente.
 */
export function DemandeActions({ demande: d, onDone, onRefresh, refreshing }: DemandeActionsProps) {
  const { submitting, error, run, reset } = useSubmit();
  const [complement, setComplement] = useState("");
  const [reference, setReference] = useState("");
  const [datePaiement, setDatePaiement] = useState("");
  const [montant, setMontant] = useState("");
  const [remisA, setRemisA] = useState("");
  const [refus, setRefus] = useState<"rejet" | "annulation" | null>(null);

  // Une autre version de la demande rend caducs le refus affiché et le motif en cours.
  useEffect(() => {
    reset();
    setRefus(null);
  }, [d.version, reset]);

  async function executer(action: Action, body: Record<string, unknown> = {}) {
    const resultat = await run<DemandeScolariteDetail>(`/demandes-documents/${d.id}/${action}`, "POST", {
      version: d.version,
      ...body,
    });
    if (resultat) onDone(SUCCES[action], resultat);
  }

  function soumettre(action: Action, body?: Record<string, unknown>) {
    return (e: FormEvent) => {
      e.preventDefault();
      if (!submitting) executer(action, body);
    };
  }

  const etape = etapeDemande(d);
  if (etape === "REJETEE" || etape === "ANNULEE") return null;

  const estReleve = d.type === "RELEVE_EXTRAIT_ANNUEL";
  const rejetable = !d.document && etape !== "DELIVREE";
  // Un relevé peut servir à plusieurs demandes : l'API exige qu'il soit d'abord remplacé ou révoqué.
  const annulable = !!d.document && (!estReleve || !!d.document.revoqueLe);
  const boutonEtape = `${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`;

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-etape">
      <h2 id="titre-etape" className="text-base font-semibold text-navy">
        {etape === "DELIVREE" ? "Annulation" : "Prochaine étape"}
      </h2>
      {CONSIGNES[etape] && <p className="mt-1 text-sm text-navy/60">{CONSIGNES[etape]}</p>}

      {refus === null && etape === "EXAMEN" && (
        <form onSubmit={soumettre("conformite", complement.trim() ? { complement: complement.trim() } : {})}>
          {!estReleve && (
            <div className="mt-3">
              <Field
                label="Mention complémentaire"
                htmlFor="complement"
                hint="Facultative, imprimée sur le document : date et intitulé de la soutenance, par exemple."
              >
                <textarea
                  id="complement"
                  rows={2}
                  maxLength={TEXTE_MAX}
                  value={complement}
                  onChange={(e) => setComplement(e.target.value)}
                  disabled={submitting}
                  className={INPUT_CLASS}
                />
              </Field>
            </div>
          )}
          <button type="submit" disabled={submitting} className={boutonEtape}>
            {submitting ? "Enregistrement…" : "Déclarer conforme"}
          </button>
        </form>
      )}

      {refus === null && etape === "PAIEMENT" && (
        <form
          onSubmit={soumettre("paiement", {
            referenceRecu: reference,
            datePaiement,
            ...(montant ? { montant: Number(montant) } : {}),
          })}
        >
          <fieldset disabled={submitting} className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
            <legend className="sr-only">Reçu de paiement</legend>
            <Field label="Référence du reçu" htmlFor="reference" required wide>
              <input
                id="reference"
                required
                minLength={3}
                maxLength={100}
                autoComplete="off"
                value={reference}
                onChange={(e) => setReference(e.target.value.toUpperCase())}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Date de paiement" htmlFor="date-paiement" required>
              <input
                id="date-paiement"
                type="date"
                required
                max={aujourdhui()}
                value={datePaiement}
                onChange={(e) => setDatePaiement(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
            <Field label="Montant (GNF)" htmlFor="montant" hint="S'il figure sur le reçu.">
              <input
                id="montant"
                type="number"
                inputMode="numeric"
                min={1}
                max={MONTANT_MAX}
                step={1}
                value={montant}
                onChange={(e) => setMontant(e.target.value)}
                className={INPUT_CLASS}
              />
            </Field>
          </fieldset>
          <button type="submit" disabled={submitting} className={boutonEtape}>
            {submitting ? "Enregistrement…" : "Constater le paiement"}
          </button>
        </form>
      )}

      {refus === null && (etape === "EDITION" || etape === "REEDITION") && (
        <button type="button" onClick={() => executer("generation")} disabled={submitting} className={boutonEtape}>
          {submitting ? "Édition…" : etape === "EDITION" ? "Éditer le document" : "Éditer à nouveau"}
        </button>
      )}

      {refus === null && (etape === "PDF_EN_COURS" || etape === "PDF_EN_ECHEC") && (
        <button type="button" onClick={onRefresh} disabled={refreshing} className={boutonEtape}>
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
          {refreshing ? "Actualisation…" : "Actualiser"}
        </button>
      )}

      {refus === null && etape === "REMISE" && (
        <form onSubmit={soumettre("delivrance", { remisA: remisA.trim() })}>
          <div className="mt-3">
            <Field
              label="Remis à"
              htmlFor="remis-a"
              hint="L'étudiant en personne, ou le nom de la personne mandatée."
              required
            >
              <input
                id="remis-a"
                required
                maxLength={REMIS_A_MAX}
                autoComplete="off"
                value={remisA}
                onChange={(e) => setRemisA(e.target.value)}
                disabled={submitting}
                className={INPUT_CLASS}
              />
            </Field>
          </div>
          <button type="submit" disabled={submitting || !remisA.trim()} className={boutonEtape}>
            {submitting ? "Enregistrement…" : "Enregistrer la remise"}
          </button>
        </form>
      )}

      {refus === null && error && (
        <>
          <ErrorState message={error} />
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
          >
            <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
            {refreshing ? "Actualisation…" : "Actualiser la demande"}
          </button>
        </>
      )}

      {refus === null && (rejetable || annulable) && (
        <div className={etape === "DELIVREE" ? "" : "mt-4 border-t border-navy/10 pt-1"}>
          <button
            type="button"
            onClick={() => {
              reset();
              setRefus(rejetable ? "rejet" : "annulation");
            }}
            disabled={submitting}
            className={`${DANGER_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
          >
            {rejetable ? "Rejeter la demande" : "Annuler le document"}
          </button>
        </div>
      )}
      {refus === null && estReleve && d.document && !annulable && (
        <p className="mt-3 text-sm text-navy/60">
          Un relevé peut servir à plusieurs demandes. Il s&rsquo;annule ici une fois remplacé après correction des
          notes, ou révoqué par l&rsquo;administrateur.
        </p>
      )}

      {refus === "rejet" && (
        <MotifForm
          id="motif-rejet"
          label="Motif du rejet"
          hint="Communiqué à l'étudiant. Le rejet est définitif, il devra refaire une demande."
          max={TEXTE_MAX}
          submitLabel="Rejeter la demande"
          pending={submitting}
          error={error}
          onSubmit={(motif) => executer("rejet", { motif })}
          onCancel={() => {
            reset();
            setRefus(null);
          }}
        />
      )}
      {refus === "annulation" && (
        <MotifForm
          id="motif-annulation"
          label="Motif de l'annulation"
          hint="Communiqué à l'étudiant. Le document ne fera plus foi, définitivement. Le reçu pourra servir à une nouvelle demande."
          min={3}
          max={TEXTE_MAX}
          submitLabel={`Annuler le document ${d.document?.numero ?? ""}`.trim()}
          pending={submitting}
          error={error}
          onSubmit={(motif) => executer("annulation", { motif })}
          onCancel={() => {
            reset();
            setRefus(null);
          }}
        />
      )}
    </section>
  );
}
