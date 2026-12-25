"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { DiplomeInstruitDetail } from "@/lib/types/diplomes";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { DANGER_BUTTON_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { etapeDiplome, MOTIF_ANNULATION_MIN, MOTIF_DIPLOME_MAX, type EtapeDiplome } from "../_lib/diplomes";
import { ErreurAction } from "./ErreurAction";
import { RemiseForm } from "./RemiseForm";

const CONSIGNES: Partial<Record<EtapeDiplome, string>> = {
  ELABORE: "Le chef de département doit signer, puis la direction. Une erreur ? Rejetez le diplôme et élaborez-en un autre.",
  SIGNE_DEPARTEMENT:
    "Le chef de département a signé, la direction doit signer à son tour. Une erreur ? Rejetez le diplôme et élaborez-en un autre.",
  PDF_EN_COURS: "Le PDF se prépare. Actualisez dans un instant pour le télécharger et le remettre.",
  PDF_EN_ECHEC: "Le PDF n'a pas pu être produit. Demandez à l'administrateur de relancer l'édition de ce document.",
  DOCUMENT_REVOQUE: "Le document a été révoqué : ce diplôme ne peut plus être remis. Annulez-le, puis élaborez-en un autre.",
  REMISE: "Imprimez le diplôme, remettez-le, puis notez à qui.",
};

const SUCCES = {
  delivrance: "Remise du diplôme enregistrée.",
  rejet: "Diplôme rejeté. Vous pouvez en élaborer un autre.",
  annulation: "Diplôme annulé : il n'est plus valide. Vous pouvez en élaborer un autre.",
};

/**
 * Suite d'un diplôme côté Scolarité : remise une fois signé, rejet avant la
 * signature de la direction, annulation après. Les signatures ne lui
 * reviennent pas.
 */
export function DiplomeActions({
  diplome: d,
  onDone,
  onRefresh,
  refreshing,
}: {
  diplome: DiplomeInstruitDetail;
  /** Reçoit le diplôme renvoyé par l'API après une action réussie. */
  onDone: (message: string, diplome: DiplomeInstruitDetail) => void;
  /** Relit le diplôme : état du PDF, ou modification par une autre personne. */
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [refus, setRefus] = useState(false);

  // Une autre version du diplôme rend caducs le refus affiché et le motif en cours.
  useEffect(() => {
    reset();
    setRefus(false);
  }, [d.version, reset]);

  const etape = etapeDiplome(d);
  if (etape === "REJETE" || etape === "ANNULE") return null;

  const rejetable = etape === "ELABORE" || etape === "SIGNE_DEPARTEMENT";

  async function executer(action: keyof typeof SUCCES, body: object) {
    const resultat = await run<DiplomeInstruitDetail>(`/diplomes/${d.id}/${action}`, "POST", {
      version: d.version,
      ...body,
    });
    if (resultat) onDone(SUCCES[action], resultat);
  }

  function basculer(ouvert: boolean) {
    reset();
    setRefus(ouvert);
  }

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-etape">
      <h2 id="titre-etape" className="text-base font-semibold text-navy">
        {etape === "DELIVRE" ? "Annulation" : "Prochaine étape"}
      </h2>
      {CONSIGNES[etape] && <p className="mt-1 text-sm text-navy/60">{CONSIGNES[etape]}</p>}

      {!refus && (etape === "PDF_EN_COURS" || etape === "PDF_EN_ECHEC") && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}
        >
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
          {refreshing ? "Actualisation…" : "Actualiser"}
        </button>
      )}
      {!refus && etape === "REMISE" && (
        <RemiseForm pending={submitting} onSubmit={(remisA) => executer("delivrance", { remisA })} />
      )}

      {refus && (
        <MotifForm
          id="motif-diplome"
          label={rejetable ? "Motif du rejet" : "Motif de l'annulation"}
          hint={
            rejetable
              ? "Lu par l'étudiant. Le rejet est définitif."
              : "Communiqué à l'étudiant et aux signataires. Le diplôme ne fera plus foi, définitivement."
          }
          min={rejetable ? 1 : MOTIF_ANNULATION_MIN}
          max={MOTIF_DIPLOME_MAX}
          submitLabel={rejetable ? "Confirmer le rejet" : `Annuler le diplôme ${d.document?.numero ?? ""}`.trim()}
          cancelLabel="Revenir"
          pending={submitting}
          error=""
          onSubmit={(motif) => executer(rejetable ? "rejet" : "annulation", { motif })}
          onCancel={() => basculer(false)}
        />
      )}
      <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser le diplôme" />

      {!refus && (
        <div className={etape === "DELIVRE" ? "" : "mt-4 border-t border-navy/10 pt-1"}>
          <button
            type="button"
            onClick={() => basculer(true)}
            disabled={submitting}
            className={`${DANGER_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
          >
            {rejetable ? "Rejeter le diplôme" : "Annuler le diplôme"}
          </button>
        </div>
      )}
    </section>
  );
}
