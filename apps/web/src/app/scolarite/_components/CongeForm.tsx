"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import type { ContenuConge } from "@/lib/types/conges-scolarite";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { libelleMotif, MOTIFS_CONGE } from "@/app/etudiant/_lib/conges";
import { JUSTIFICATION_MAX } from "../_lib/conges";
import { Formulaire } from "@/components/formulaire/Formulaire";

interface CongeFormProps {
  initial?: ContenuConge;
  /** Champs placés avant le contenu (choix de l'étudiant à la création). */
  children?: ReactNode;
  /** Faux tant que ces champs ne sont pas remplis. */
  pret?: boolean;
  submitLabel: string;
  pending: boolean;
  error: string;
  onSubmit: (contenu: ContenuConge) => void;
  onCancel?: () => void;
}

/** Motif, période et exposé d'une demande de congé, à la création ou sur un brouillon. */
export function CongeForm({
  initial,
  children,
  pret = true,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: CongeFormProps) {
  const [motif, setMotif] = useState(initial?.motif ?? "");
  const [dateDebut, setDateDebut] = useState(initial?.dateDebut ?? "");
  const [dateFin, setDateFin] = useState(initial?.dateFin ?? "");
  const [justification, setJustification] = useState(initial?.justification ?? "");
  // Un motif ajouté par configuration reste proposé sur la demande qui le porte.
  const connus = Object.keys(MOTIFS_CONGE);
  const motifs = initial && !connus.includes(initial.motif) ? [...connus, initial.motif] : connus;
  const complet = pret && !!motif && !!dateDebut && !!dateFin && !!justification.trim();

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (!complet || pending) return;
    onSubmit({ motif, dateDebut, dateFin, justification: justification.trim() });
  }

  return (
    <Formulaire onSubmit={enregistrer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {children}
        <Field label="Motif" htmlFor="motif-conge" required wide>
          <select
            id="motif-conge"
            required
            value={motif}
            onChange={(e) => setMotif(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          >
            <option value="">Choisir</option>
            {motifs.map((m) => (
              <option key={m} value={m}>
                {libelleMotif(m)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Premier jour" htmlFor="date-debut" required>
          <input
            id="date-debut"
            type="date"
            required
            value={dateDebut}
            onChange={(e) => setDateDebut(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Dernier jour" htmlFor="date-fin" hint="Inclus. Un an au plus." required>
          <input
            id="date-fin"
            type="date"
            required
            min={dateDebut || undefined}
            value={dateFin}
            onChange={(e) => setDateFin(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Exposé de la demande" htmlFor="justification" hint="L'étudiant pourra le lire." required wide>
          <textarea
            id="justification"
            required
            rows={5}
            maxLength={JUSTIFICATION_MAX}
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
            disabled={pending}
            className={INPUT_CLASS}
          />
        </Field>
      </div>
      {error && <ErrorState message={error} />}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pending} className={PRIMARY_BUTTON_CLASS}>
          {pending ? "Enregistrement…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={pending} className={SECONDARY_BUTTON_CLASS}>
            Annuler
          </button>
        )}
      </div>
    </Formulaire>
  );
}
