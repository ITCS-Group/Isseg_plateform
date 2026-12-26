"use client";

import { useEffect, useRef, useState } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { DANGER_BUTTON_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import type { ApplicationImport, ImportParcoursupDetail } from "@/lib/types/imports-parcoursup";
import { aImporter, MOTIF_IMPORT_MAX } from "../_lib/imports";
import { ErreurAction } from "./ErreurAction";

/**
 * Suite d'un import : validation ou abandon, puis création des dossiers. L'API
 * les crée par lots ; l'écran demande le lot suivant tant qu'il en reste. Après
 * une coupure, la création reprend sans doublon.
 */
export function ImportActions({
  importe: i,
  onDone,
  onRefresh,
  refreshing,
}: {
  importe: ImportParcoursupDetail;
  onDone: (suivant: ImportParcoursupDetail, message?: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<"valider" | "abandonner" | null>(null);
  const [creation, setCreation] = useState(false);
  const [arret, setArret] = useState("");
  const affiche = useRef(true);
  useEffect(() => {
    affiche.current = true;
    return () => {
      affiche.current = false;
    };
  }, []);

  if (i.statut !== "A_VALIDER" && i.statut !== "EN_COURS") return null;

  const base = `/imports-parcoursup/${i.id}`;
  const restantes = aImporter(i);

  async function creer() {
    setArret("");
    setCreation(true);
    // Quitter la page arrête la demande des lots suivants ; ce qui est créé le reste.
    while (affiche.current) {
      const lot = await run<ApplicationImport>(`${base}/application`, "POST");
      if (!lot || !affiche.current) break;
      if (lot.restantes === 0) {
        onDone(lot, "Import terminé.");
        break;
      }
      onDone(lot);
      if (lot.traitees === 0) {
        setArret("La création n'avance plus, peut-être parce qu'un collègue l'a aussi lancée. Réessayez dans un instant.");
        break;
      }
    }
    if (affiche.current) setCreation(false);
  }

  async function valider() {
    const valide = await run<ImportParcoursupDetail>(`${base}/validation`, "POST");
    if (!valide) return;
    setMode(null);
    onDone(valide);
    await creer();
  }

  async function abandonner(motifAbandon: string) {
    const abandonne = await run<ImportParcoursupDetail>(`${base}/abandon`, "POST", { motif: motifAbandon });
    if (abandonne) onDone(abandonne, "Import abandonné.");
  }

  function choisir(prochain: typeof mode) {
    reset();
    setMode(prochain);
  }

  if (i.statut === "EN_COURS") {
    const total = i.bilan.IMPORTEE + restantes;
    return (
      <section aria-labelledby="titre-creation" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <h2 id="titre-creation" className="text-base font-semibold text-navy">
          Création des dossiers
        </h2>
        <p className="mt-1 text-sm text-navy/70" role="status">
          {i.bilan.IMPORTEE} dossier(s) créé(s), {restantes} à créer.
        </p>
        <progress
          aria-label="Avancement de la création"
          max={total || 1}
          value={i.bilan.IMPORTEE}
          className="mt-3 h-2 w-full accent-navy"
        />
        {creation ? (
          <p className="mt-2 text-sm text-navy/70">
            En cours. Gardez cette page ouverte ; après une coupure, la création reprend où elle s&rsquo;est arrêtée.
          </p>
        ) : (
          <>
            {arret && <p className="mt-3 text-sm text-status-orange">{arret}</p>}
            <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser l'import" />
            <button type="button" onClick={creer} className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}>
              Reprendre la création
            </button>
          </>
        )}
      </section>
    );
  }

  return (
    <section aria-labelledby="titre-etape" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-etape" className="text-base font-semibold text-navy">
        Prochaine étape
      </h2>
      <p className="mt-1 text-sm text-navy/70">
        {restantes > 0
          ? "Vérifiez les lignes, écartez celles qui ne doivent pas être importées, puis validez."
          : "Aucune ligne ne peut être importée. Abandonnez cet import, corrigez le fichier, puis déposez-le de nouveau."}
        {restantes > 0 &&
          i.bilan.REJETEE > 0 &&
          " Les lignes refusées ne bloquent pas les autres : corrigez-les et déposez de nouveau le fichier après cet import."}
      </p>

      {mode === null && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {restantes > 0 && (
            <button type="button" onClick={() => choisir("valider")} className={PRIMARY_BUTTON_CLASS}>
              Valider l&rsquo;import
            </button>
          )}
          <button type="button" onClick={() => choisir("abandonner")} className={DANGER_BUTTON_CLASS}>
            Abandonner l&rsquo;import
          </button>
        </div>
      )}
      {mode === "valider" && (
        <>
          <ConfirmPanel
            id="validation"
            title={`Créer ${restantes} dossier(s) d'inscription pour ${i.annee} ?`}
            confirmLabel="Créer les dossiers"
            pendingLabel="Validation…"
            pending={submitting}
            tone="primary"
            onConfirm={valider}
            onCancel={() => choisir(null)}
          >
            {i.bilan.A_CREER > 0 && `${i.bilan.A_CREER} étudiant(s) seront créés avec un compte inactif. `}
            Les dossiers seront des brouillons : pièces, reçu et validation physique restent à faire. Cette étape ne
            s&rsquo;annule pas.
          </ConfirmPanel>
          <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser l'import" />
        </>
      )}
      {mode === "abandonner" && (
        <>
          <MotifForm
            id="motif-abandon"
            label="Motif de l'abandon"
            hint="Rien ne sera créé. Le rapport reste consultable et le fichier pourra être déposé de nouveau."
            max={MOTIF_IMPORT_MAX}
            submitLabel="Abandonner l'import"
            pending={submitting}
            error=""
            onSubmit={abandonner}
            onCancel={() => choisir(null)}
          />
          <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser l'import" />
        </>
      )}
    </section>
  );
}
