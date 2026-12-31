"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { messageEcriture } from "@/app/energie/_lib/energie";
import { aujourdhui } from "@/app/scolarite/_lib/inscriptions";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";
import type { Consommable, MouvementEtStock, TypeMouvement } from "@/lib/types/laboratoires";
import { useCleEnvoi } from "@/lib/useCleEnvoi";
import { API_LABORATOIRES, formatQuantite, lireQuantite, QUANTITE_ATTENDUE, TEXTE_MAX } from "../_lib/laboratoires";

/** Entrée en stock, ou sortie hors séance — POST /laboratoires/consommables/:id/mouvements. */
export function MouvementForm({
  consommable: c,
  type,
  onDone,
  onCancel,
}: {
  consommable: Consommable;
  type: TypeMouvement;
  onDone: (message: string, consommable: Consommable) => void;
  onCancel: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const envoi = useCleEnvoi();
  const [date, setDate] = useState(aujourdhui);
  const [quantite, setQuantite] = useState("");
  const [motif, setMotif] = useState("");
  const sortie = type === "SORTIE";
  const lue = lireQuantite(quantite);
  const trop = sortie && !!lue && Number(lue) > Number(c.stock);

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const contenu = { type, date, quantite: lue, motif: motif.trim() || null };
    const fait = await run<MouvementEtStock>(`${API_LABORATOIRES}/consommables/${c.id}/mouvements`, "POST", {
      ...contenu,
      cleIdempotence: envoi.clePour(contenu),
    });
    if (!fait) return;
    envoi.oublier();
    onDone(
      `${sortie ? "Sortie" : "Entrée"} de ${formatQuantite(fait.mouvement.quantite, c.unite)} enregistrée.`,
      fait.consommable,
    );
  }

  return (
    <Formulaire onSubmit={enregistrer} className="mt-4 rounded-xl border border-navy/10 bg-page p-3 md:p-4">
      <h3 className="text-sm font-semibold text-navy">{sortie ? "Sortie hors séance" : "Entrée en stock"}</h3>
      {sortie && (
        <p className="mt-1 text-xs text-navy/60">
          Perte, casse ou péremption. Ce qu&rsquo;une séance consomme se saisit avec la séance.
        </p>
      )}
      <fieldset disabled={submitting} className="mt-3 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={`Quantité, en ${c.unite}`} htmlFor="quantite" required>
          <input
            id="quantite"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            required
            value={quantite}
            onChange={(e) => setQuantite(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Exigence
          pour="quantite"
          manque={!!quantite.trim() && (!lue || trop)}
          message={trop ? `Il reste ${formatQuantite(c.stock, c.unite)}.` : QUANTITE_ATTENDUE}
        />
        <Field label="Date" htmlFor="date" required>
          <input
            id="date"
            type="date"
            required
            min="2000-01-01"
            max={aujourdhui()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label={sortie ? "Motif" : "Provenance"} htmlFor="motif" required={sortie} wide>
          <input
            id="motif"
            type="text"
            required={sortie}
            maxLength={TEXTE_MAX}
            placeholder={sortie ? "Ex. flacon cassé" : "Ex. commande de la rentrée"}
            value={motif}
            onChange={(e) => setMotif(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
      </fieldset>
      <FormFooter
        validationError=""
        apiError={messageEcriture(error, envoi.protege())}
        submitting={submitting}
        submitLabel={sortie ? "Enregistrer la sortie" : "Enregistrer l'entrée"}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
