"use client";

import { useState } from "react";
import type { MemoireSuiviDetail, SujetMemoire } from "@/lib/types/memoires";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { SujetsProches } from "@/app/etudiant/_components/SujetsProches";
import { PROBLEMATIQUE_MAX, SUJET_MAX, SUJET_MIN } from "@/app/etudiant/_lib/memoire";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { MOTIF_MEMOIRE_MAX } from "../_lib/memoires";

/** Nouvelle formulation d'un sujet déjà validé, avec son motif — PUT /memoires/:id. */
export function ReformulationForm({
  memoire: m,
  pending,
  onSubmit,
  onCancel,
}: {
  memoire: MemoireSuiviDetail;
  pending: boolean;
  onSubmit: (reformulation: SujetMemoire & { motif: string }) => void;
  onCancel: () => void;
}) {
  const [sujet, setSujet] = useState(m.sujet);
  const [problematique, setProblematique] = useState(m.problematique ?? "");
  const [motif, setMotif] = useState("");
  // Même mise en forme que l'API, qui compte les caractères ensuite.
  const sujetNet = sujet.trim().replace(/\s+/g, " ");
  const change = sujetNet !== m.sujet || problematique.trim() !== (m.problematique ?? "");

  function envoyer() {
    if (!change || pending) return;
    onSubmit({
      sujet: sujetNet,
      // L'API efface un champ facultatif absent : tous sont renvoyés.
      ...(problematique.trim() ? { problematique: problematique.trim() } : {}),
      ...(m.encadrantSouhaite ? { encadrantSouhaite: m.encadrantSouhaite } : {}),
      motif: motif.trim(),
    });
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-4 space-y-4 rounded-xl border border-navy/10 bg-page p-3">
      <p className="text-sm text-navy">
        L&rsquo;étudiant et l&rsquo;encadrant seront prévenus. Le sujet reste validé et l&rsquo;encadrement ne change
        pas.
      </p>
      <Field label="Sujet" htmlFor="sujet-reformule" hint={`De ${SUJET_MIN} à ${SUJET_MAX} caractères.`} required>
        <textarea
          id="sujet-reformule"
          required
          rows={3}
          minLength={SUJET_MIN}
          maxLength={SUJET_MAX}
          value={sujet}
          disabled={pending}
          onChange={(e) => setSujet(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
      <SujetsProches
        sujet={sujetNet}
        valide={sujetNet.length >= SUJET_MIN && !pending}
        sujetActuel={m.sujet}
        note="C'est un signalement. Seul un sujet identique à un mémoire déjà enregistré est refusé."
      />
      <Field label="Problématique (facultatif)" htmlFor="problematique-reformulee">
        <textarea
          id="problematique-reformulee"
          rows={5}
          maxLength={PROBLEMATIQUE_MAX}
          value={problematique}
          disabled={pending}
          onChange={(e) => setProblematique(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
      <Field
        label="Motif de la reformulation"
        htmlFor="motif-reformulation"
        hint="Conservé dans l'historique, que l'étudiant lit."
        required
      >
        <textarea
          id="motif-reformulation"
          required
          rows={3}
          maxLength={MOTIF_MEMOIRE_MAX}
          value={motif}
          disabled={pending}
          onChange={(e) => setMotif(e.target.value)}
          className={INPUT_CLASS}
        />
      </Field>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending || !change} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Envoi…" : "Enregistrer le nouveau sujet"}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
          Revenir
        </button>
      </div>
    </Formulaire>
  );
}
