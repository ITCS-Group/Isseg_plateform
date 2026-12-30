"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";
import type { CampagneAdmissionDetail, ContenuCampagne } from "@/lib/types/admission-master";
import { FRAIS_MAX, LIBELLE_PIECE_MAX, PIECES_MAX, PLACES_MAX } from "../_lib/admission-master";

interface LignePiece {
  cle: number;
  id?: string;
  libelle: string;
  obligatoire: boolean;
}

/**
 * Places, date limite, frais et pièces d'une campagne. `children` : champs propres
 * à l'ouverture (programme et année), qui ne changent plus ensuite.
 */
export function CampagneForm({
  initial,
  submitLabel,
  submitting,
  error,
  onSubmit,
  onCancel,
  children,
}: {
  initial?: CampagneAdmissionDetail;
  submitLabel: string;
  submitting: boolean;
  error: string;
  onSubmit: (contenu: ContenuCampagne) => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const [places, setPlaces] = useState(initial ? String(initial.places) : "");
  const [dateLimite, setDateLimite] = useState(initial?.dateLimite ?? "");
  const [frais, setFrais] = useState(initial?.fraisDossier ? String(initial.fraisDossier) : "");
  const [pieces, setPieces] = useState<LignePiece[]>(() => (initial?.pieces ?? []).map((p, cle) => ({ ...p, cle })));
  const prochaineCle = useRef(pieces.length);

  const modifier = (cle: number, champs: Partial<LignePiece>) =>
    setPieces((ps) => ps.map((p) => (p.cle === cle ? { ...p, ...champs } : p)));

  function ajouter() {
    const cle = prochaineCle.current++;
    setPieces((ps) => [...ps, { cle, libelle: "", obligatoire: true }]);
  }

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    onSubmit({
      places: Number(places),
      dateLimite,
      fraisDossier: frais ? Number(frais) : null,
      pieces: pieces.map(({ id, libelle, obligatoire }) => ({
        ...(id && { id }),
        libelle: libelle.trim(),
        obligatoire,
      })),
    });
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {children}
        <Field label="Nombre de places" htmlFor="places" required>
          <input
            id="places"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={PLACES_MAX}
            step={1}
            value={places}
            onChange={(e) => setPlaces(e.target.value)}
            disabled={submitting}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Dernier jour de dépôt" htmlFor="date-limite" hint="Ce jour est compris." required>
          <input
            id="date-limite"
            type="date"
            required
            min="2020-01-01"
            max="2099-12-31"
            value={dateLimite}
            onChange={(e) => setDateLimite(e.target.value)}
            disabled={submitting}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Frais de dossier, en GNF"
          htmlFor="frais"
          hint="Laissez vide s'il n'y en a pas. Ils ne sont pas remboursés : l'accord de chaque candidat est demandé."
        >
          <input
            id="frais"
            type="number"
            inputMode="numeric"
            min={1}
            max={FRAIS_MAX}
            step={1}
            value={frais}
            onChange={(e) => setFrais(e.target.value)}
            disabled={submitting}
            className={INPUT_CLASS}
          />
        </Field>
      </div>

      <fieldset className="mt-6 min-w-0 border-t border-navy/10 pt-4">
        <legend className="sr-only">Pièces demandées</legend>
        <p aria-hidden="true" className="text-base font-semibold text-navy">
          Pièces demandées
        </p>
        <p className="mt-1 text-sm text-navy/60">
          Un dossier n&rsquo;est recevable qu&rsquo;avec toutes ses pièces obligatoires.
        </p>
        {pieces.length === 0 && <p className="mt-3 text-sm text-navy/60">Aucune pièce demandée pour l&rsquo;instant.</p>}
        <ul className="mt-3 space-y-3">
          {pieces.map((p, i) => (
            <li key={p.cle} className="rounded-xl border border-navy/10 bg-page p-3">
              <Field label={`Pièce ${i + 1}`} htmlFor={`piece-${p.cle}`} required>
                <input
                  id={`piece-${p.cle}`}
                  type="text"
                  required
                  minLength={2}
                  maxLength={LIBELLE_PIECE_MAX}
                  placeholder="Ex. copie du diplôme de licence"
                  value={p.libelle}
                  onChange={(e) => modifier(p.cle, { libelle: e.target.value })}
                  disabled={submitting}
                  className={INPUT_CLASS}
                />
              </Field>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <label className="flex min-h-[2.75rem] items-center gap-2 text-sm text-navy sm:min-h-0">
                  <input
                    type="checkbox"
                    checked={p.obligatoire}
                    onChange={(e) => modifier(p.cle, { obligatoire: e.target.checked })}
                    disabled={submitting}
                    className="h-4 w-4 accent-navy"
                  />
                  Obligatoire
                </label>
                <button
                  type="button"
                  onClick={() => setPieces((ps) => ps.filter((x) => x.cle !== p.cle))}
                  disabled={submitting}
                  aria-label={`Retirer la pièce ${i + 1}`}
                  className="min-h-[2.75rem] text-sm font-medium text-status-red underline underline-offset-2 disabled:opacity-40 sm:min-h-0"
                >
                  Retirer
                </button>
              </div>
            </li>
          ))}
        </ul>
        {pieces.length < PIECES_MAX && (
          <button
            type="button"
            onClick={ajouter}
            disabled={submitting}
            className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}
          >
            <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
            Ajouter une pièce
          </button>
        )}
      </fieldset>

      <FormFooter
        validationError=""
        apiError={error}
        submitting={submitting}
        submitLabel={submitLabel}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
