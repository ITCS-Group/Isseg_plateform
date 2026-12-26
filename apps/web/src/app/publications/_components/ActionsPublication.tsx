"use client";

import { useEffect, useState } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { MotifForm } from "@/app/etudiant/_components/MotifForm";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import type { PublicationDetail, StatutPublication } from "@/lib/types/publications";
import { aLaPiece, API_PUBLICATIONS, estRetirable, isbnObligatoire, MOTIF_RETRAIT_MAX } from "../_lib/publications";
import { AvisForm, DecisionForm, DepotForm, IsbnForm, ParutionForm } from "./EtapeForms";

/** Ce que la publication attend, dit à qui la consulte seulement. */
const ATTENTE: Partial<Record<StatutPublication, string>> = {
  DEPOSEE: "Le manuscrit doit être transmis au comité de lecture.",
  EN_LECTURE: "Le comité de lecture examine le manuscrit.",
  A_REVISER: "Les auteurs doivent remettre un manuscrit révisé.",
  ACCEPTEE: "La version finale et l'ISBN sont réunis avant la parution.",
};

/** Refus que l'API formule avec ses termes internes, redits pour l'écran. */
function messageRefus(error: string): string {
  if (error.startsWith("Action impossible")) {
    return "Cette publication a changé entre-temps. Actualisez-la pour voir où elle en est.";
  }
  if (error.startsWith("Registre de numérotation")) {
    return "Aucun numéro automatique n'est disponible : demandez à l'administrateur de créer le registre des publications, ou saisissez un code d'archive.";
  }
  return error.replace(/^codeArchive : /, "Code d'archive : ");
}

type Mode = "transmettre" | "avis" | "decision" | "isbn" | "parution" | "depot" | "retirer";

/** Étape attendue : le service des Éditions suit le dossier, la DGA Recherche décide pour le comité. */
export function ActionsPublication({
  publication: p,
  gere,
  decide,
  onDone,
  onRefresh,
  refreshing,
}: {
  publication: PublicationDetail;
  gere: boolean;
  decide: boolean;
  onDone: (message: string, resultat: PublicationDetail) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<Mode | null>(null);

  // Une autre version de la publication rend caducs le refus affiché et la saisie ouverte.
  useEffect(() => {
    reset();
    setMode(null);
  }, [p.version, reset]);

  const aDeposer = p.statut === "PUBLIEE" && !p.depotBibliothequeLe;
  const attente = aDeposer ? "Une copie doit être remise à la Bibliothèque." : ATTENTE[p.statut];
  if (!attente) return null;

  async function agir(route: string, fait: string, corps: object = {}, avecVersion = true) {
    const r = await run<PublicationDetail>(`${API_PUBLICATIONS}/${p.id}/${route}`, "POST", {
      ...corps,
      ...(avecVersion ? { version: p.version } : {}),
    });
    if (r) onDone(fait, r);
  }

  function choisir(suivant: Mode | null) {
    reset();
    setMode(suivant);
  }

  const formulaire = { submitting, onCancel: () => choisir(null) };
  const bouton = (vers: Mode, label: string, principal = true) => (
    <button
      type="button"
      onClick={() => choisir(vers)}
      className={principal ? PRIMARY_BUTTON_CLASS : SECONDARY_BUTTON_CLASS}
    >
      {label}
    </button>
  );
  const nbAvis = p.avis.filter((a) => a.tour === p.tour).length;
  const manquePourParaitre = [
    ...(aLaPiece(p, "VERSION_FINALE") ? [] : ["joignez la version finale"]),
    ...(!p.isbn && isbnObligatoire(p.type) ? ["attribuez l'ISBN"] : []),
  ];

  function etape() {
    switch (mode) {
      case "transmettre":
        return (
          <ConfirmPanel
            id="transmission"
            title="Transmettre au comité de lecture ?"
            confirmLabel="Confirmer la transmission"
            pendingLabel="Envoi…"
            pending={submitting}
            tone="primary"
            onConfirm={() => agir("transmission", "Publication transmise au comité.")}
            onCancel={() => choisir(null)}
          >
            La notice et le manuscrit ne pourront plus changer pendant la lecture.
          </ConfirmPanel>
        );
      case "avis":
        // Sans version : deux avis peuvent se saisir en même temps.
        return <AvisForm {...formulaire} onSubmit={(corps) => agir("avis", "Avis enregistré.", corps, false)} />;
      case "decision":
        return <DecisionForm {...formulaire} onSubmit={(corps) => agir("decision", "Décision enregistrée.", corps)} />;
      case "isbn":
        return (
          <IsbnForm {...formulaire} actuel={p.isbn} onSubmit={(corps) => agir("isbn", "ISBN enregistré.", corps)} />
        );
      case "parution":
        return <ParutionForm {...formulaire} onSubmit={(corps) => agir("publication", "Parution enregistrée.", corps)} />;
      case "depot":
        return (
          <DepotForm
            {...formulaire}
            onSubmit={(corps) => agir("depot-bibliotheque", "Remise à la Bibliothèque enregistrée.", corps)}
          />
        );
      case "retirer":
        return (
          <MotifForm
            id="motif-retrait"
            label="Motif du retrait"
            hint="Le dossier sera clos et ne pourra pas être rouvert."
            max={MOTIF_RETRAIT_MAX}
            submitLabel="Confirmer le retrait"
            cancelLabel="Revenir"
            pending={submitting}
            error=""
            onSubmit={(motif) => agir("retrait", "Publication retirée.", { motif })}
            onCancel={() => choisir(null)}
          />
        );
    }

    let consigne = attente;
    let boutons = null;
    if (p.statut === "DEPOSEE" || p.statut === "A_REVISER") {
      const pret = aLaPiece(p, "MANUSCRIT");
      const revise = p.statut === "A_REVISER" ? "manuscrit révisé" : "manuscrit";
      consigne = pret ? `Le ${revise} est joint : il peut partir au comité de lecture.` : `Joignez le ${revise} plus bas.`;
      boutons = pret && bouton("transmettre", "Transmettre au comité");
    } else if (p.statut === "EN_LECTURE") {
      const recus = `${nbAvis} avis enregistré${nbAvis > 1 ? "s" : ""} pour cette lecture.`;
      if (!gere) {
        consigne =
          nbAvis === 0
            ? "Le service des Éditions doit d'abord enregistrer les avis du comité."
            : `${recus} À lire plus bas avant de décider.`;
      } else if (nbAvis === 0) {
        consigne = "Enregistrez les avis des membres du comité.";
      } else {
        consigne = decide ? recus : `${recus} La décision revient à la DGA Recherche.`;
      }
      boutons = (
        <>
          {gere && bouton("avis", "Enregistrer un avis", nbAvis === 0)}
          {decide && nbAvis > 0 && bouton("decision", "Enregistrer la décision")}
        </>
      );
    } else if (p.statut === "ACCEPTEE") {
      const pret = manquePourParaitre.length === 0;
      consigne = pret ? "Tout est prêt pour la parution." : `Avant la parution, ${manquePourParaitre.join(" et ")}.`;
      boutons = (
        <>
          {bouton("isbn", p.isbn ? "Remplacer l'ISBN" : "Attribuer l'ISBN", !p.isbn && isbnObligatoire(p.type))}
          {pret && bouton("parution", "Enregistrer la parution")}
        </>
      );
    } else {
      boutons = bouton("depot", "Enregistrer la remise");
    }
    return (
      <>
        <p className="mt-1 text-sm text-navy/70">{consigne}</p>
        {boutons && <div className="mt-4 flex flex-col gap-2 sm:flex-row">{boutons}</div>}
      </>
    );
  }

  return (
    <section aria-labelledby="titre-actions" className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 id="titre-actions" className="text-base font-semibold text-navy">
        Prochaine étape
      </h2>
      {gere || (decide && p.statut === "EN_LECTURE") ? etape() : <p className="mt-1 text-sm text-navy/70">{attente}</p>}
      <ErreurAction
        message={messageRefus(error)}
        onRefresh={onRefresh}
        refreshing={refreshing}
        label="Actualiser la publication"
      />
      {gere && estRetirable(p.statut) && mode === null && (
        <div className="mt-4 border-t border-navy/10 pt-4">
          <button
            type="button"
            onClick={() => choisir("retirer")}
            className={`${DANGER_BUTTON_CLASS} w-full sm:w-auto`}
          >
            Retirer la publication
          </button>
        </div>
      )}
    </section>
  );
}
