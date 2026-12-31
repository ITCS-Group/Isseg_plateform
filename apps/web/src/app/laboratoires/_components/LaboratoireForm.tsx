"use client";

import { useState, type FormEvent } from "react";
import { EntityPicker, type PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { API_MESSAGES } from "@/app/messages/_lib/messages";
import { Formulaire } from "@/components/formulaire/Formulaire";
import { LocalPicker } from "@/components/LocalPicker";
import type { Laboratoire, LaboratoireSaisie } from "@/lib/types/laboratoires";
import type { DestinatairePossible } from "@/lib/types/messagerie";
import { LIBELLE_MAX } from "../_lib/laboratoires";

/** Fiche d'un laboratoire : code (à la création), libellé, local, responsable, activité (ensuite). */
export function LaboratoireForm({
  initial,
  submitLabel,
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: Laboratoire;
  submitLabel: string;
  submitting: boolean;
  error: string;
  onSubmit: (laboratoire: LaboratoireSaisie) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState("");
  const [libelle, setLibelle] = useState(initial?.libelle ?? "");
  const [actif, setActif] = useState(initial?.actif ?? true);
  const [local, setLocal] = useState<PickerOption | null>(
    initial?.local
      ? {
          id: initial.local.id,
          primary: initial.local.code,
          secondary: `${initial.local.libelle}, ${initial.local.batiment}`,
        }
      : null,
  );
  const [responsable, setResponsable] = useState<PickerOption | null>(
    initial?.responsable
      ? { id: initial.responsable.id, primary: `${initial.responsable.prenom} ${initial.responsable.nom}` }
      : null,
  );

  function envoyer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    onSubmit({
      ...(initial ? { actif } : { code: code.trim() }),
      libelle: libelle.trim(),
      localId: local?.id ?? null,
      responsableId: responsable?.id ?? null,
    });
  }

  return (
    <Formulaire onSubmit={envoyer} className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {!initial && (
          <Field label="Code" htmlFor="code" hint="Unique. Il ne change plus ensuite." required>
            <input
              id="code"
              type="text"
              required
              maxLength={30}
              pattern="[A-Za-z0-9][A-Za-z0-9_\-]*"
              title="lettres sans accent, chiffres, tiret"
              placeholder="Ex. LAB-CHIM"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              disabled={submitting}
              className={INPUT_CLASS}
            />
          </Field>
        )}
        <Field label="Nom du laboratoire" htmlFor="libelle" required wide={!!initial}>
          <input
            id="libelle"
            type="text"
            required
            minLength={2}
            maxLength={LIBELLE_MAX}
            placeholder="Ex. laboratoire de chimie"
            value={libelle}
            onChange={(e) => setLibelle(e.target.value)}
            disabled={submitting}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Responsable"
          htmlFor="responsable"
          hint="Cette personne tiendra les séances, les stocks et le matériel. Son rôle ne change pas."
        >
          <EntityPicker<DestinatairePossible>
            id="responsable"
            path={`${API_MESSAGES}/destinataires`}
            minRecherche={2}
            value={responsable}
            onChange={setResponsable}
            toOption={(p) => ({
              id: p.id,
              primary: `${p.prenom} ${p.nom}`,
              secondary: [p.poste, p.departement].filter(Boolean).join(", "),
            })}
            emptyLabel="Aucun responsable"
            searchLabel="Rechercher un membre du personnel"
            searchPlaceholder="Nom, fonction ou département…"
            itemLabel="personne(s)"
            noItemsLabel="Personne ne correspond."
            allowClear
            disabled={submitting}
          />
        </Field>
        <Field label="Local" htmlFor="local">
          <LocalPicker id="local" value={local} onChange={setLocal} emptyLabel="Aucun local" disabled={submitting} />
        </Field>
        {initial && (
          <label className="col-span-full flex items-start gap-2 text-sm text-navy">
            <input
              type="checkbox"
              checked={actif}
              onChange={(e) => setActif(e.target.checked)}
              disabled={submitting}
              className="mt-0.5 h-4 w-4 flex-shrink-0 accent-navy"
            />
            <span>
              Laboratoire en service
              <span className="block text-xs text-navy/60">
                Décochez pour arrêter toute saisie. L&rsquo;historique reste consultable.
              </span>
            </span>
          </label>
        )}
      </div>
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
