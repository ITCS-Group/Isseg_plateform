"use client";

import { useState, type FormEvent } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { ChoixPersonnel, type PersonneChoisie } from "@/app/pedagogie/_components/ChoixPersonnel";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface DesignationChefProps {
  /** Préfixe des identifiants de la page. */
  id: string;
  titre: string;
  /** Ce qui est dit de la personne en place, ou de son absence. */
  etat: string;
  /** `false` : personne n'est désigné. */
  enPlace: boolean;
  /** `false` : lecture seule. */
  gestion: boolean;
  peutDesigner?: boolean;
  textes: {
    designer: string;
    changer: string;
    choix: string;
    /** Conséquences du choix, au-dessus du bouton. */
    note: string;
    retirer: string;
    titreRetrait: string;
    noteRetrait: string;
    confirmerRetrait: string;
  };
  submitting: boolean;
  error: string;
  reset: () => void;
  /** Renvoient `true` si l'API a accepté. */
  onDesigner: (personne: PersonneChoisie) => Promise<boolean>;
  onRetirer: () => Promise<boolean>;
}

/** Désignation et retrait d'un responsable : chef d'une section, directeur d'un département. */
export function DesignationChef({
  id,
  titre,
  etat,
  enPlace,
  gestion,
  peutDesigner = true,
  textes,
  submitting,
  error,
  reset,
  onDesigner,
  onRetirer,
}: DesignationChefProps) {
  const [mode, setMode] = useState<"" | "choix" | "retrait">("");
  const [personne, setPersonne] = useState<PersonneChoisie | null>(null);

  function ouvrir(suivant: typeof mode) {
    reset();
    setPersonne(null);
    setMode(suivant);
  }

  async function designer(e: FormEvent) {
    e.preventDefault();
    if (personne && (await onDesigner(personne))) setMode("");
  }

  async function retirer() {
    if (await onRetirer()) setMode("");
  }

  return (
    <section
      aria-labelledby={`titre-${id}`}
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
    >
      <h2 id={`titre-${id}`} className="text-base font-semibold text-navy">
        {titre}
      </h2>
      <p className="mt-1 break-words text-sm text-navy">{etat}</p>

      {gestion && mode === "" && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          {peutDesigner && (
            <button type="button" onClick={() => ouvrir("choix")} className={SECONDARY_BUTTON_CLASS}>
              {enPlace ? textes.changer : textes.designer}
            </button>
          )}
          {enPlace && (
            <button type="button" onClick={() => ouvrir("retrait")} className={DANGER_BUTTON_CLASS}>
              {textes.retirer}
            </button>
          )}
        </div>
      )}

      {mode === "choix" && (
        <Formulaire onSubmit={designer} className="mt-4 rounded-xl border border-navy/10 bg-page p-4">
          <ChoixPersonnel
            id={id}
            label={textes.choix}
            value={personne}
            onChange={setPersonne}
            disabled={submitting}
            required
          />
          <p className="mt-3 text-sm text-navy/70">{textes.note}</p>
          {error && <ErrorState message={error} />}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
              {submitting ? "Enregistrement…" : "Désigner cette personne"}
            </button>
            <button type="button" onClick={() => ouvrir("")} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
              Annuler
            </button>
          </div>
        </Formulaire>
      )}

      {mode === "retrait" && enPlace && (
        <>
          <ConfirmPanel
            id={`retrait-${id}`}
            tone="danger"
            title={textes.titreRetrait}
            confirmLabel={textes.confirmerRetrait}
            pendingLabel="Retrait…"
            pending={submitting}
            onConfirm={retirer}
            onCancel={() => ouvrir("")}
          >
            {textes.noteRetrait}
          </ConfirmPanel>
          {error && <ErrorState message={error} />}
        </>
      )}
    </section>
  );
}
