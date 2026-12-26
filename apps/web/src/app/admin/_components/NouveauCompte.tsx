"use client";

import { useState } from "react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { ChampMotDePasse } from "@/components/formulaire/ChampMotDePasse";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

/** Création d'un compte, avec un premier rôle si besoin — POST /utilisateurs (ADMIN). */
export function NouveauCompte({
  roles,
  onDone,
  onCancel,
}: {
  roles: { id: string; nomRole: string }[];
  onDone: (nom: string) => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [prenom, setPrenom] = useState("");
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [confirmation, setConfirmation] = useState("");

  async function creer() {
    if (submitting) return;
    const compte = await run<{ id: string }>("/utilisateurs", "POST", {
      prenom: prenom.trim(),
      nom: nom.trim(),
      email: email.trim(),
      motDePasse,
      ...(roleId ? { roleIds: [roleId] } : {}),
    });
    if (compte) onDone(`${prenom.trim()} ${nom.trim()}`);
  }

  return (
    <Formulaire
      onSubmit={() => void creer()}
      aria-labelledby="titre-nouveau-compte"
      className="mb-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
    >
      <h3 id="titre-nouveau-compte" className="text-base font-semibold text-navy">
        Nouveau compte
      </h3>
      <fieldset disabled={submitting} className="mt-4 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <legend className="sr-only">Personne et accès</legend>
        <Field label="Prénom" htmlFor="compte-prenom" required>
          <input
            id="compte-prenom"
            required
            autoComplete="off"
            value={prenom}
            onChange={(e) => setPrenom(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Nom" htmlFor="compte-nom" required>
          <input
            id="compte-nom"
            required
            autoComplete="off"
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Adresse e-mail" htmlFor="compte-email" hint="Elle sert d'identifiant de connexion." required>
          <input
            id="compte-email"
            type="email"
            required
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Rôle" htmlFor="compte-role" hint="Facultatif. D'autres rôles s'ajoutent ensuite, dans la liste.">
          <select
            id="compte-role"
            value={roleId}
            onChange={(e) => setRoleId(e.target.value)}
            className={INPUT_CLASS}
          >
            <option value="">Aucun pour l&rsquo;instant</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nomRole}
              </option>
            ))}
          </select>
        </Field>
        <ChampMotDePasse
          id="compte-mot-de-passe"
          label="Mot de passe"
          value={motDePasse}
          onChange={setMotDePasse}
          regles
        />
        <ChampMotDePasse
          id="compte-confirmation"
          label="Confirmer le mot de passe"
          value={confirmation}
          onChange={setConfirmation}
        />
        <Exigence
          pour="compte-confirmation"
          manque={!!confirmation && confirmation !== motDePasse}
          message="Les deux mots de passe sont différents."
        />
      </fieldset>
      {error && <ErrorState message={error} />}
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
          Annuler
        </button>
        <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
          {submitting ? "Création…" : "Créer le compte"}
        </button>
      </div>
    </Formulaire>
  );
}
