"use client";

import { useState } from "react";
import type { TypeDepense } from "@/lib/types/engagements";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import { SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { BADGE_NEUTRE } from "@/components/diplomes/signataire";
import type { ContenuReference } from "../_lib/types-depense";
import { PieceExigeeLigne } from "./PieceExigeeLigne";
import { ReferenceForm } from "./ReferenceForm";
import { useEditionReference } from "./useEditionReference";

/** Ajout d'une pièce exigée — POST /types-depense/:id/pieces. Son code unique empêche un doublon. */
function NouvellePiece({
  typeId,
  onDone,
  onCancel,
}: {
  typeId: string;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();

  async function ajouter(contenu: ContenuReference, code: string) {
    const { description, ...reste } = contenu;
    const corps = { code, ...reste, ...(description ? { description } : {}) };
    if (await run(`/types-depense/${typeId}/pieces`, "POST", corps)) onDone("Pièce ajoutée.");
  }

  return (
    <div className="mt-3 rounded-xl border border-navy/10 bg-page p-3">
      <ReferenceForm piece submitLabel="Ajouter la pièce" pending={submitting} onSubmit={ajouter} onCancel={onCancel} />
      {error && <ErrorState message={error} />}
    </div>
  );
}

/** Un type de dépense et ses pièces exigées ; modifiable par les rôles qui tiennent le référentiel. */
export function TypeDepenseCarte({
  type: t,
  gestion,
  onDone,
}: {
  type: TypeDepense;
  gestion: boolean;
  onDone: (message: string) => void;
}) {
  const edition = useEditionReference(t, `/types-depense/${t.id}`, onDone);
  const [ouvert, setOuvert] = useState(false);
  const [ajout, setAjout] = useState(false);
  const exigees = t.piecesExigees.filter((p) => p.actif).length;

  return (
    <li className="rounded-2xl border border-navy/10 bg-white p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="break-words font-medium text-navy">{t.libelle}</p>
          <p className="mt-1 break-words text-xs text-navy/60">
            {t.code} · {exigees === 0 ? "Aucune pièce exigée" : `${exigees} pièce(s) exigée(s)`}
          </p>
          {!t.actif && (
            <div className="mt-2">
              <StatusBadge label="Retiré" className={BADGE_NEUTRE} />
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setOuvert((o) => !o)}
          aria-expanded={ouvert}
          aria-label={`${ouvert ? "Fermer" : "Ouvrir"} le type ${t.libelle}`}
          className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
        >
          {ouvert ? "Fermer" : "Ouvrir"}
        </button>
      </div>

      {/* Masqué et non démonté : fermer la carte ne perd pas une saisie. */}
      <div hidden={!ouvert}>
        {t.description && <p className="mt-3 whitespace-pre-line break-words text-sm text-navy/70">{t.description}</p>}
        {gestion && !edition.initial && (
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={edition.ouvrir} disabled={edition.submitting} className={SECONDARY_BUTTON_CLASS}>
              Modifier le type
            </button>
            <button
              type="button"
              onClick={() =>
                edition.basculer(t.actif ? "Type retiré : il n'est plus proposé." : "Type de nouveau proposé.")
              }
              disabled={edition.submitting}
              className={SECONDARY_BUTTON_CLASS}
            >
              {edition.submitting ? "Envoi…" : t.actif ? "Ne plus proposer" : "Proposer de nouveau"}
            </button>
          </div>
        )}
        {edition.initial && (
          <ReferenceForm
            initial={edition.initial}
            submitLabel="Enregistrer le type"
            pending={edition.submitting}
            onSubmit={edition.modifier}
            onCancel={edition.fermer}
          />
        )}
        {edition.error && <ErrorState message={edition.error} />}

        <h3 className="mt-4 border-t border-navy/10 pt-4 text-sm font-semibold text-navy">Pièces exigées</h3>
        {t.piecesExigees.length === 0 && (
          <p className="mt-2 text-sm text-navy/60">Aucune : un dossier de ce type part avec les pièces de votre choix.</p>
        )}
        {t.piecesExigees.length > 0 && (
          <ul className="mt-3 divide-y divide-navy/5">
            {t.piecesExigees.map((p) => (
              <PieceExigeeLigne key={p.id} piece={p} gestion={gestion} onDone={onDone} />
            ))}
          </ul>
        )}
        {gestion &&
          (ajout ? (
            <NouvellePiece
              typeId={t.id}
              onDone={(message) => {
                setAjout(false);
                onDone(message);
              }}
              onCancel={() => setAjout(false)}
            />
          ) : (
            <button type="button" onClick={() => setAjout(true)} className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}>
              Ajouter une pièce
            </button>
          ))}
      </div>
    </li>
  );
}
