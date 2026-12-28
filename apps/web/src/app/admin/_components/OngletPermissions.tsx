"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import {
  DANGER_BUTTON_CLASS,
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { Formulaire } from "@/components/formulaire/Formulaire";

export interface PermissionItem {
  id: string;
  nomPermission: string;
  description?: string;
}

/** « Écrire inscriptions » → « ECRIRE_INSCRIPTIONS », le format exigé par l'API. */
const enNom = (saisie: string) =>
  saisie
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[\s-]+/g, "_");

/** L'API n'exige aucune permission sur ses routes : les accès viennent des rôles. */
export function PorteePermissions() {
  return (
    <p className="mb-4 rounded-xl bg-navy/5 p-3 text-sm text-navy/70">
      Les accès dépendent aujourd&rsquo;hui du rôle. Une permission n&rsquo;ouvre et ne ferme aucun écran tant
      qu&rsquo;elle n&rsquo;est pas prise en compte dans l&rsquo;application.
    </p>
  );
}

/** Création d'une permission — POST /permissions (ADMIN). */
function NouvellePermission({ onDone, onCancel }: { onDone: (nom: string) => void; onCancel: () => void }) {
  const { submitting, error, run } = useSubmit();
  const [nom, setNom] = useState("");
  const [description, setDescription] = useState("");

  async function creer() {
    if (submitting) return;
    const creee = await run<PermissionItem>("/permissions", "POST", {
      nomPermission: nom,
      ...(description.trim() ? { description: description.trim() } : {}),
    });
    if (creee) onDone(creee.nomPermission);
  }

  return (
    <Formulaire
      onSubmit={() => void creer()}
      aria-labelledby="titre-nouvelle-permission"
      className="mb-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
    >
      <h3 id="titre-nouvelle-permission" className="text-base font-semibold text-navy">
        Nouvelle permission
      </h3>
      <fieldset disabled={submitting} className="mt-4 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <legend className="sr-only">Permission</legend>
        <Field label="Nom" htmlFor="permission-nom" hint="Action puis ressource, par exemple READ_BIBLIOTHEQUE." required>
          <input
            id="permission-nom"
            required
            pattern="[A-Z][A-Z0-9_]*"
            title="lettres, chiffres et _, en commençant par une lettre"
            autoComplete="off"
            value={nom}
            onChange={(e) => setNom(enNom(e.target.value))}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Description" htmlFor="permission-description" hint="Facultatif. Ce que la permission autorise.">
          <input
            id="permission-description"
            autoComplete="off"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      {error && <ErrorState message={error} />}
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Création…" : "Créer la permission"}
        </button>
      </div>
    </Formulaire>
  );
}

/** Une permission et sa suppression — DELETE /permissions/:id, refusée tant qu'un rôle la porte. */
function LignePermission({
  permission: p,
  roles,
  onSupprimee,
}: {
  permission: PermissionItem;
  roles: string[];
  onSupprimee: () => void;
}) {
  const { submitting, error, run, reset } = useSubmit();
  const [confirme, setConfirme] = useState(false);

  async function supprimer() {
    if ((await run(`/permissions/${p.id}`, "DELETE")) !== null) onSupprimee();
  }

  return (
    <li className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="break-words font-medium text-navy">{p.nomPermission}</p>
          {p.description && <p className="mt-0.5 break-words text-sm text-navy/70">{p.description}</p>}
          <p className="mt-0.5 break-words text-xs text-navy/60">
            {roles.length > 0 ? `Attribuée à ${roles.join(", ")}` : "Attribuée à aucun rôle"}
          </p>
        </div>
        {!confirme && roles.length === 0 && (
          <button
            type="button"
            onClick={() => setConfirme(true)}
            aria-label={`Supprimer ${p.nomPermission}`}
            className={`${DANGER_BUTTON_CLASS} flex-shrink-0`}
          >
            Supprimer
          </button>
        )}
      </div>
      {confirme && (
        <ConfirmPanel
          id={`permission-${p.id}`}
          title={`Supprimer la permission ${p.nomPermission} ?`}
          confirmLabel="Supprimer la permission"
          pendingLabel="Suppression…"
          pending={submitting}
          tone="danger"
          onConfirm={() => void supprimer()}
          onCancel={() => {
            reset();
            setConfirme(false);
          }}
        />
      )}
      {error && <ErrorState message={error} />}
    </li>
  );
}

/** Onglet « Permissions » : liste, création et suppression. */
export function OngletPermissions({
  permissions,
  error,
  roles,
  onChange,
}: {
  permissions: PermissionItem[] | null;
  error: string;
  roles: { nomRole: string; permissions: { id: string }[] }[];
  /** Relit les permissions et les rôles après une écriture. */
  onChange: () => void;
}) {
  const [creation, setCreation] = useState(false);
  const [message, setMessage] = useState("");

  return (
    <section>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-lg font-semibold text-navy">Permissions</h2>
        <button
          type="button"
          onClick={() => {
            setMessage("");
            setCreation((v) => !v);
          }}
          aria-expanded={creation}
          className={PRIMARY_BUTTON_CLASS}
        >
          <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
          Créer une permission
        </button>
      </div>

      <PorteePermissions />
      {creation && (
        <NouvellePermission
          onDone={(nom) => {
            setCreation(false);
            setMessage(`Permission ${nom} créée. Attribuez-la depuis l'onglet Rôles.`);
            onChange();
          }}
          onCancel={() => setCreation(false)}
        />
      )}
      {message && (
        <div className="mb-4">
          <SuccessMessage>{message}</SuccessMessage>
        </div>
      )}

      {error && <ErrorState message={error} onRetry={onChange} />}
      {permissions === null && !error && <LoadingState label="Chargement des permissions…" />}
      {permissions?.length === 0 && <EmptyState message="Aucune permission pour le moment." />}
      {permissions && permissions.length > 0 && (
        <ul className="divide-y divide-navy/10 rounded-2xl border border-navy/10 bg-white">
          {permissions.map((p) => (
            <LignePermission
              key={p.id}
              permission={p}
              roles={roles.filter((r) => r.permissions.some((x) => x.id === p.id)).map((r) => r.nomRole)}
              onSupprimee={() => {
                setMessage(`Permission ${p.nomPermission} supprimée.`);
                onChange();
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
