"use client";

import { useState, type FormEvent } from "react";
import type { PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { montantSaisi } from "@/app/finance/_lib/engagements";
import { LocalPicker } from "@/components/LocalPicker";
import type { GroupeElectrogene } from "@/lib/types/energie";
import { CODE_GROUPE_PATTERN, LIBELLE_GROUPE_MAX, lireLitres } from "../_lib/energie";
import { Formulaire } from "@/components/formulaire/Formulaire";

export interface ContenuGroupe {
  code: string;
  libelle: string;
  localId: string | null;
  capaciteLitres: string;
  seuilAlerteLitres: string | null;
}

/** Groupe électrogène (création et modification) ; le code ne change plus ensuite. */
export function GroupeForm({
  initial,
  submitLabel,
  submitting,
  apiError,
  onSubmit,
  onCancel,
}: {
  initial?: GroupeElectrogene;
  submitLabel: string;
  submitting: boolean;
  apiError: string;
  onSubmit: (contenu: ContenuGroupe) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(initial?.code ?? "");
  const [libelle, setLibelle] = useState(initial?.libelle ?? "");
  const [local, setLocal] = useState<PickerOption | null>(
    initial?.local
      ? { id: initial.local.id, primary: initial.local.code, secondary: `${initial.local.libelle}, ${initial.local.batiment}` }
      : null,
  );
  const [capacite, setCapacite] = useState(initial ? montantSaisi(initial.capaciteLitres) : "");
  const [seuil, setSeuil] = useState(initial?.seuilAlerteLitres ? montantSaisi(initial.seuilAlerteLitres) : "");
  const [manque, setManque] = useState("");

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const capaciteLitres = lireLitres(capacite);
    const seuilAlerteLitres = seuil.trim() ? lireLitres(seuil) : null;
    const probleme = !libelle.trim()
      ? "Indiquez le libellé."
      : !capaciteLitres || Number(capaciteLitres) <= 0
        ? "Indiquez une capacité positive, en litres."
        : seuil.trim() &&
            (!seuilAlerteLitres || Number(seuilAlerteLitres) <= 0 || Number(seuilAlerteLitres) >= Number(capaciteLitres))
          ? "Le seuil d'alerte doit être positif et inférieur à la capacité."
          : "";
    setManque(probleme);
    if (probleme || !capaciteLitres) return;
    onSubmit({
      code: code.trim().toUpperCase(),
      libelle: libelle.trim(),
      localId: local?.id ?? null,
      capaciteLitres,
      seuilAlerteLitres,
    });
  }

  return (
    <Formulaire onSubmit={enregistrer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        {!initial && (
          <Field label="Code" htmlFor="code" required hint="Ex. GE-01. Il doit être unique et ne change plus ensuite.">
            <input
              id="code"
              required
              maxLength={30}
              pattern={CODE_GROUPE_PATTERN}
              title="Lettres sans accent, chiffres, « - » ou « _ »"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className={`${INPUT_CLASS} font-mono uppercase`}
            />
          </Field>
        )}
        <Field label="Libellé" htmlFor="libelle" required wide={!!initial}>
          <input
            id="libelle"
            required
            maxLength={LIBELLE_GROUPE_MAX}
            value={libelle}
            onChange={(e) => setLibelle(e.target.value)}
            placeholder="Groupe du bâtiment administratif"
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Local où il est installé" htmlFor="local-groupe" wide>
          <LocalPicker
            id="local-groupe"
            value={local}
            onChange={setLocal}
            emptyLabel="Non précisé"
            disabled={submitting}
          />
        </Field>
        <Field label="Capacité du réservoir (litres)" htmlFor="capacite" required>
          <input
            id="capacite"
            required
            inputMode="decimal"
            autoComplete="off"
            value={capacite}
            onChange={(e) => setCapacite(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label="Seuil d'alerte (litres)"
          htmlFor="seuil"
          hint="Facultatif. Laissé vide, le seuil commun s'applique : une part de la capacité."
        >
          <input
            id="seuil"
            inputMode="decimal"
            autoComplete="off"
            value={seuil}
            onChange={(e) => setSeuil(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      <FormFooter
        validationError={manque}
        apiError={apiError}
        submitting={submitting}
        submitLabel={submitLabel}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
