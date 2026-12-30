"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { SOUS_SERVICE_LABELS } from "@/app/assistance/_lib/assistance";
import { DetailItem, Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";
import type { FichePersonnel } from "@/lib/types/personnel";
import type { SousServiceIT } from "@/lib/types/support-it";

interface FicheTechnicienProps {
  fiche: FichePersonnel;
  editing: boolean;
  submitting: boolean;
  apiError?: string;
  onEdit: () => void;
  onSubmit: (sousService: SousServiceIT) => void;
  onCancel: () => void;
}

/** Sous-service informatique, sans lequel un technicien ne reçoit aucune requête. */
export function FicheTechnicien({
  fiche,
  editing,
  submitting,
  apiError,
  onEdit,
  onSubmit,
  onCancel,
}: FicheTechnicienProps) {
  const { technicien, actif } = fiche;
  return (
    <section
      aria-labelledby="titre-technicien"
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
    >
      <h2 id="titre-technicien" className="text-base font-semibold text-navy">
        Support informatique
      </h2>
      {!technicien && (
        <p className="mt-1 text-sm text-navy/60">
          {actif
            ? "Cette personne n'est pas technicien du support informatique : aucune requête ne peut lui être confiée."
            : "Cette personne n'est pas technicien. Réactivez d'abord sa fiche si elle doit le devenir."}
        </p>
      )}
      {technicien && !editing && (
        <dl className="mt-4">
          <DetailItem label="Sous-service">{SOUS_SERVICE_LABELS[technicien.sousService]}</DetailItem>
        </dl>
      )}
      {(technicien || actif) && (
        <p className="mt-3 text-sm text-navy/60">
          Pour traiter des requêtes, la personne doit aussi avoir le rôle « Technicien » sur son compte :
          c&apos;est l&apos;administrateur qui le donne.
        </p>
      )}
      {editing ? (
        <FormulaireTechnicien
          initial={technicien?.sousService ?? null}
          submitting={submitting}
          apiError={apiError}
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      ) : (
        (technicien || actif) && (
          <button type="button" onClick={onEdit} className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}>
            {technicien ? "Changer de sous-service" : "Enregistrer comme technicien"}
          </button>
        )
      )}
    </section>
  );
}

interface FormulaireProps {
  initial: SousServiceIT | null;
  submitting: boolean;
  apiError?: string;
  onSubmit: (sousService: SousServiceIT) => void;
  onCancel: () => void;
}

function FormulaireTechnicien({ initial, submitting, apiError, onSubmit, onCancel }: FormulaireProps) {
  const [sousService, setSousService] = useState<SousServiceIT | "">(initial ?? "");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (sousService) onSubmit(sousService);
  }

  return (
    <Formulaire onSubmit={handleSubmit} className="mt-4">
      <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <legend className="sr-only">Rattachement au support informatique</legend>
        <Field
          label="Sous-service"
          htmlFor="sous-service"
          required
          hint={initial ? "La personne ne verra plus les requêtes de son ancien sous-service." : undefined}
        >
          <select
            id="sous-service"
            required
            value={sousService}
            onChange={(e) => setSousService(e.target.value as SousServiceIT | "")}
            className={INPUT_CLASS}
          >
            <option value="">Choisir…</option>
            {(Object.keys(SOUS_SERVICE_LABELS) as SousServiceIT[]).map((s) => (
              <option key={s} value={s}>
                {SOUS_SERVICE_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
      </fieldset>
      <FormFooter
        validationError=""
        apiError={apiError}
        submitting={submitting}
        submitLabel={initial ? "Enregistrer" : "Enregistrer comme technicien"}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
