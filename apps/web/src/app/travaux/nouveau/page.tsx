"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { LocalPicker } from "@/components/LocalPicker";
import type { DemandeTravaux } from "@/lib/types/travaux";
import {
  API_TRAVAUX,
  CORPS_METIER,
  CORPS_METIER_LABELS,
  EMPLACEMENT_MAX,
  PAGE_TRAVAUX,
  TEXTE_TRAVAUX_MAX,
} from "../_lib/travaux";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Signalement d'un problème dans un bâtiment — POST /demandes-travaux. Les photos s'ajoutent sur la fiche. */
export default function SignalerTravauxPage() {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const [local, setLocal] = useState<PickerOption | null>(null);
  const [saisie, setSaisie] = useState({ emplacement: "", corpsMetier: "", description: "", signalantExterne: "" });
  const [urgent, setUrgent] = useState(false);
  const [manque, setManque] = useState("");

  async function signaler(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const emplacement = saisie.emplacement.trim();
    const description = saisie.description.trim();
    const probleme = !description
      ? "Décrivez le problème."
      : !local && !emplacement
        ? "Choisissez un local ou indiquez l'emplacement."
        : "";
    setManque(probleme);
    if (probleme) return;
    const cree = await run<DemandeTravaux>(API_TRAVAUX, "POST", {
      description,
      corpsMetier: saisie.corpsMetier,
      urgent,
      ...(local ? { localId: local.id } : {}),
      ...(emplacement ? { emplacement } : {}),
      ...(saisie.signalantExterne.trim() ? { signalantExterne: saisie.signalantExterne.trim() } : {}),
    });
    if (cree) router.push(`${PAGE_TRAVAUX}/${cree.id}`);
  }

  const champ = (nom: keyof typeof saisie) => ({
    id: nom,
    value: saisie[nom],
    onChange: (e: { target: { value: string } }) => setSaisie({ ...saisie, [nom]: e.target.value }),
    className: INPUT_CLASS,
  });

  return (
    <div>
      <BackLink href={PAGE_TRAVAUX} label="Retour aux demandes" />
      <div className="mt-3">
        <PageHeader
          title="Signaler un problème"
          description="Fuite, panne, dégradation : le chargé des travaux est prévenu aussitôt. Vous pourrez ajouter des photos ensuite."
        />
      </div>
      <Formulaire onSubmit={signaler} className="mt-6 max-w-3xl rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          <Field label="Que se passe-t-il ?" htmlFor="description" required wide>
            <textarea required rows={4} maxLength={TEXTE_TRAVAUX_MAX} {...champ("description")} />
          </Field>
          <Field label="Local" htmlFor="local" wide>
            <LocalPicker id="local" value={local} onChange={setLocal} emptyLabel="Aucun local choisi" disabled={submitting} />
          </Field>
          <Field
            label="Emplacement précis"
            htmlFor="emplacement"
            required={!local}
            hint={local ? "Facultatif : au fond de la salle, près de la porte…" : "Si le local n'est pas dans la liste."}
          >
            <input maxLength={EMPLACEMENT_MAX} {...champ("emplacement")} />
          </Field>
          <Field label="Corps de métier" htmlFor="corpsMetier" required hint="Choisissez « Autre » en cas de doute.">
            <select required {...champ("corpsMetier")}>
              <option value="" disabled>
                Choisir…
              </option>
              {CORPS_METIER.map((c) => (
                <option key={c} value={c}>
                  {CORPS_METIER_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Personne qui signale"
            htmlFor="signalantExterne"
            hint="Seulement si vous signalez pour quelqu'un d'autre, après un appel par exemple."
            wide
          >
            <input maxLength={EMPLACEMENT_MAX} autoComplete="off" {...champ("signalantExterne")} />
          </Field>
          <label className="flex items-center gap-2 text-sm font-medium text-navy">
            <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="h-4 w-4" />
            C&rsquo;est urgent
          </label>
        </fieldset>
        <FormFooter
          validationError={manque}
          // Panne réseau : le signalement a pu partir, un second envoi ferait doublon.
          apiError={
            error.startsWith("Erreur réseau")
              ? "Erreur réseau : vérifiez dans la liste des demandes que le signalement n'est pas déjà parti avant de recommencer."
              : error
          }
          submitting={submitting}
          submitLabel="Envoyer le signalement"
          onCancel={() => router.push(PAGE_TRAVAUX)}
        />
      </Formulaire>
    </div>
  );
}
