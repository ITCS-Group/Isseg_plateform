"use client";

import { useEffect, useState } from "react";
import type { ContenuModele, ModeleActe } from "@/lib/types/projets-actes";
import { BADGE_NEUTRE } from "@/components/diplomes/signataire";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { ErreurAction } from "@/app/scolarite/_components/ErreurAction";
import { libelleRubrique } from "../_lib/courriers";
import { ModeleForm } from "./ModeleForm";
import { TexteActe } from "./TexteActe";

const CHAMPS = ["rubrique", "libelle", "corps"] as const;

/** Un modèle : son texte, et pour la rédaction, sa modification et son retrait — PATCH /modeles-actes/:id. */
export function ModeleCarte({
  modele: m,
  redaction,
  onDone,
  onRefresh,
  refreshing,
}: {
  modele: ModeleActe;
  redaction: boolean;
  onDone: (message: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [ouvert, setOuvert] = useState(false);
  /** Modèle tel qu'à l'ouverture du formulaire : un collègue peut le modifier pendant la saisie. */
  const [edition, setEdition] = useState<ModeleActe | null>(null);

  // Une autre version rend caduc le refus affiché ; le texte en cours de saisie reste.
  useEffect(() => {
    reset();
  }, [m.version, reset]);

  async function envoyer(corps: object, message: string) {
    const suivant = await run<ModeleActe>(`/modeles-actes/${m.id}`, "PATCH", { version: m.version, ...corps });
    if (!suivant) return;
    setEdition(null);
    onDone(message);
  }

  function modifier(contenu: ContenuModele) {
    // Seuls les champs changés ici partent : ceux d'un collègue ne reviennent pas à leur ancienne valeur.
    const changes = CHAMPS.filter((c) => contenu[c] !== edition?.[c]);
    return envoyer(Object.fromEntries(changes.map((c) => [c, contenu[c]])), "Modèle enregistré.");
  }

  return (
    <li className="rounded-2xl border border-navy/10 bg-white p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="break-words font-medium text-navy">{m.libelle}</p>
          <p className="mt-1 break-all text-xs text-navy/60">
            {libelleRubrique(m.rubrique)} · {m.code}
          </p>
          {!m.actif && (
            <div className="mt-2">
              <StatusBadge label="Retiré" className={BADGE_NEUTRE} />
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setOuvert((o) => !o)}
          aria-expanded={ouvert}
          aria-label={`${ouvert ? "Fermer" : "Ouvrir"} le modèle ${m.libelle}`}
          className={`${SECONDARY_BUTTON_CLASS} flex-shrink-0`}
        >
          {ouvert ? "Fermer" : "Ouvrir"}
        </button>
      </div>

      {/* Masqué et non démonté : fermer la carte ne perd pas une saisie. */}
      <div hidden={!ouvert}>
        <TexteActe corps={m.corps} />
        {redaction && !edition && (
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                reset();
                setEdition(m);
              }}
              disabled={submitting}
              className={SECONDARY_BUTTON_CLASS}
            >
              Modifier
            </button>
            <button
              type="button"
              onClick={() =>
                envoyer(
                  { actif: !m.actif },
                  m.actif ? "Modèle retiré : il n'est plus proposé." : "Modèle de nouveau proposé.",
                )
              }
              disabled={submitting}
              className={SECONDARY_BUTTON_CLASS}
            >
              {submitting ? "Envoi…" : m.actif ? "Ne plus proposer" : "Proposer de nouveau"}
            </button>
          </div>
        )}
        {edition && edition.version !== m.version && (
          <p
            role="status"
            className="mt-3 rounded-xl border border-status-orange/30 bg-status-orange/5 p-3 text-sm text-status-orange"
          >
            Un collègue a modifié ce modèle pendant votre saisie. Comparez avec ce qui est affiché plus haut : seuls
            les champs que vous avez changés le remplaceront.
          </p>
        )}
        {edition && (
          <ModeleForm
            initial={edition}
            submitLabel="Enregistrer le modèle"
            pending={submitting}
            onSubmit={modifier}
            onCancel={() => {
              reset();
              setEdition(null);
            }}
          />
        )}
        <ErreurAction message={error} onRefresh={onRefresh} refreshing={refreshing} label="Actualiser les modèles" />
      </div>
    </li>
  );
}
