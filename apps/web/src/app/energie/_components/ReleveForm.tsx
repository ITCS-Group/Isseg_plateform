"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { lireMontant } from "@/app/finance/_lib/engagements";
import type { ReleveEtGroupe, TypeReleve } from "@/lib/types/energie";
import { useCleEnvoi } from "@/lib/useCleEnvoi";
import {
  API_GROUPES,
  heureLocale,
  LIBELLE_GROUPE_MAX,
  lireLitres,
  messageEcriture,
  OBSERVATIONS_MAX,
  versIso,
} from "../_lib/energie";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Relevé de niveau ou livraison de carburant — POST /groupes-electrogenes/:id/releves. */
export function ReleveForm({
  groupeId,
  onDone,
  onCancel,
}: {
  groupeId: string;
  onDone: (resultat: ReleveEtGroupe) => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const envoi = useCleEnvoi();
  const [type, setType] = useState<TypeReleve>("NIVEAU");
  const [le, setLe] = useState(() => heureLocale(new Date()));
  const [saisie, setSaisie] = useState({ niveau: "", quantite: "", montant: "", fournisseur: "", observations: "" });
  const [manque, setManque] = useState("");
  const livraison = type === "APPROVISIONNEMENT";

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const niveauLitres = lireLitres(saisie.niveau);
    const quantiteLitres = lireLitres(saisie.quantite);
    const montant = lireMontant(saisie.montant);
    const probleme = !niveauLitres
      ? "Indiquez le niveau en litres, avec deux décimales au plus."
      : livraison && (!quantiteLitres || Number(quantiteLitres) <= 0)
        ? "Indiquez la quantité livrée, en litres."
        : livraison && saisie.montant.trim() && !montant
          ? "Le montant doit être positif, avec deux décimales au plus."
          : "";
    setManque(probleme);
    if (probleme) return;
    const contenu = {
      type,
      releveLe: versIso(le),
      niveauLitres,
      observations: saisie.observations.trim() || undefined,
      ...(livraison
        ? { quantiteLitres, montant: montant ?? undefined, fournisseur: saisie.fournisseur.trim() || undefined }
        : {}),
    };
    const r = await run<ReleveEtGroupe>(`${API_GROUPES}/${groupeId}/releves`, "POST", {
      ...contenu,
      cleIdempotence: envoi.clePour(contenu),
    });
    if (!r) return;
    envoi.oublier();
    onDone(r);
  }

  const champ = (nom: keyof typeof saisie) => ({
    id: nom,
    value: saisie[nom],
    onChange: (e: { target: { value: string } }) => setSaisie({ ...saisie, [nom]: e.target.value }),
    className: INPUT_CLASS,
  });

  return (
    <Formulaire onSubmit={enregistrer} className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
      <h2 className="text-base font-semibold text-navy">Nouveau relevé</h2>
      <fieldset disabled={submitting} className="mt-3 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <Field label="Que relevez-vous ?" htmlFor="type-releve" required>
          <select
            id="type-releve"
            value={type}
            onChange={(e) => setType(e.target.value as TypeReleve)}
            className={INPUT_CLASS}
          >
            <option value="NIVEAU">Le niveau du réservoir</option>
            <option value="APPROVISIONNEMENT">Une livraison de carburant</option>
          </select>
        </Field>
        <Field label="Date et heure" htmlFor="releve-le" required>
          <input
            id="releve-le"
            type="datetime-local"
            required
            value={le}
            onChange={(e) => setLe(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        {livraison && (
          <Field label="Quantité livrée (litres)" htmlFor="quantite" required>
            <input required inputMode="decimal" autoComplete="off" {...champ("quantite")} />
          </Field>
        )}
        <Field label={livraison ? "Niveau après livraison (litres)" : "Niveau (litres)"} htmlFor="niveau" required>
          <input required inputMode="decimal" autoComplete="off" {...champ("niveau")} />
        </Field>
        {livraison && (
          <>
            <Field label="Montant payé (GNF)" htmlFor="montant" hint="Facultatif.">
              <input inputMode="decimal" autoComplete="off" {...champ("montant")} />
            </Field>
            <Field label="Fournisseur" htmlFor="fournisseur" hint="Facultatif.">
              <input maxLength={LIBELLE_GROUPE_MAX} {...champ("fournisseur")} />
            </Field>
          </>
        )}
        <Field label="Observations" htmlFor="observations" wide>
          <textarea rows={2} maxLength={OBSERVATIONS_MAX} {...champ("observations")} />
        </Field>
      </fieldset>
      <FormFooter
        validationError={manque}
        apiError={messageEcriture(error, envoi.protege())}
        submitting={submitting}
        submitLabel="Enregistrer le relevé"
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
