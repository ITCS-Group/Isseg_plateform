"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { EntityPicker, type PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { messageEcriture } from "@/app/energie/_lib/energie";
import { aujourdhui } from "@/app/scolarite/_lib/inscriptions";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";
import type { ClasseLaboratoire, Consommable, SeanceTp } from "@/lib/types/laboratoires";
import { useCleEnvoi } from "@/lib/useCleEnvoi";
import {
  API_LABORATOIRES,
  CONSOMMATIONS_MAX,
  EFFECTIF_MAX,
  formatQuantite,
  lireQuantite,
  OBSERVATIONS_SEANCE_MAX,
  pageLaboratoire,
  QUANTITE_ATTENDUE,
} from "../../_lib/laboratoires";

type Consommation = Pick<Consommable, "id" | "designation" | "unite" | "stock"> & { quantite: string };

/** Séance tenue, avec ce qu'elle a consommé — POST /laboratoires/:id/seances. */
export default function EnregistrerSeancePage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const envoi = useCleEnvoi();
  const [saisie, setSaisie] = useState(() => ({
    date: aujourdhui(),
    debut: "",
    fin: "",
    intitule: "",
    effectif: "",
    observations: "",
  }));
  const [classe, setClasse] = useState<PickerOption | null>(null);
  const [consommations, setConsommations] = useState<Consommation[]>([]);
  const retour = pageLaboratoire(params.id);

  const champ = (nom: keyof typeof saisie) => ({
    id: nom,
    value: saisie[nom],
    onChange: (e: { target: { value: string } }) => setSaisie({ ...saisie, [nom]: e.target.value }),
    className: INPUT_CLASS,
  });

  function ajouter({ id, designation, unite, stock }: Consommable) {
    if (consommations.some((c) => c.id === id)) return;
    setConsommations([...consommations, { id, designation, unite, stock, quantite: "" }]);
  }

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const contenu = {
      date: saisie.date,
      debut: saisie.debut,
      fin: saisie.fin,
      intitule: saisie.intitule.trim(),
      classeId: classe?.id ?? null,
      effectif: Number(saisie.effectif),
      observations: saisie.observations.trim() || null,
      consommations: consommations.map((c) => ({ consommableId: c.id, quantite: lireQuantite(c.quantite) })),
    };
    const corps = { ...contenu, cleIdempotence: envoi.clePour(contenu) };
    if (await run<SeanceTp>(`${API_LABORATOIRES}/${encodeURIComponent(params.id)}/seances`, "POST", corps)) {
      envoi.oublier();
      router.push(retour);
    }
  }

  return (
    <div>
      <BackLink href={retour} label="Retour au laboratoire" />
      <div className="mt-3">
        <PageHeader
          title="Enregistrer une séance"
          description="Une séance qui a eu lieu. Ce qu'elle a consommé sort du stock."
        />
      </div>
      <Formulaire onSubmit={enregistrer} className="mt-6 rounded-2xl border border-navy/10 bg-white p-4 md:p-6">
        <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Travaux pratiques" htmlFor="intitule" required wide>
            <input
              type="text"
              required
              minLength={2}
              maxLength={300}
              placeholder="Ex. dosage acide-base"
              {...champ("intitule")}
            />
          </Field>
          <Field label="Date" htmlFor="date" required>
            <input type="date" required min="2000-01-01" max={aujourdhui()} {...champ("date")} />
          </Field>
          <Field label="Début" htmlFor="debut" required>
            <input type="time" required {...champ("debut")} />
          </Field>
          <Field label="Fin" htmlFor="fin" required>
            <input type="time" required {...champ("fin")} />
          </Field>
          <Exigence
            pour="fin"
            manque={!!saisie.debut && !!saisie.fin && saisie.fin <= saisie.debut}
            message="La fin doit suivre le début."
          />
          <div className="min-w-0 sm:col-span-2">
            <Field label="Classe" htmlFor="classe" hint="Laissez vide pour un groupe extérieur ou plusieurs classes.">
              <EntityPicker<ClasseLaboratoire>
                id="classe"
                path={`${API_LABORATOIRES}/classes`}
                value={classe}
                onChange={setClasse}
                toOption={(c) => ({ id: c.id, primary: c.codeClasse, secondary: c.libelle })}
                emptyLabel="Aucune classe"
                searchLabel="Rechercher une classe"
                itemLabel="classe(s)"
                noItemsLabel="Aucune classe enregistrée."
                allowClear
                disabled={submitting}
              />
            </Field>
          </div>
          <Field label="Participants" htmlFor="effectif" required>
            <input
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={EFFECTIF_MAX}
              step={1}
              {...champ("effectif")}
            />
          </Field>
        </fieldset>

        <h2 className="mt-6 text-base font-semibold text-navy">Consommables utilisés</h2>
        {consommations.length > 0 && (
          <ul className="mt-2 divide-y divide-navy/5 rounded-xl border border-navy/10">
            {consommations.map((c, i) => {
              const id = `quantite-${c.id}`;
              const quantite = lireQuantite(c.quantite);
              return (
                <li key={c.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <Field
                      label={`${c.designation}, en ${c.unite}`}
                      htmlFor={id}
                      hint={`En stock : ${formatQuantite(c.stock, c.unite)}`}
                      required
                    >
                      <input
                        id={id}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        required
                        value={c.quantite}
                        onChange={(e) =>
                          setConsommations(consommations.map((x, j) => (j === i ? { ...x, quantite: e.target.value } : x)))
                        }
                        disabled={submitting}
                        className={INPUT_CLASS}
                      />
                    </Field>
                    <Exigence
                      pour={id}
                      manque={!!c.quantite.trim() && (!quantite || Number(quantite) > Number(c.stock))}
                      message={quantite ? "C'est plus que le stock." : QUANTITE_ATTENDUE}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setConsommations(consommations.filter((x) => x.id !== c.id))}
                    disabled={submitting}
                    aria-label={`Retirer ${c.designation}`}
                    className={`${SECONDARY_BUTTON_CLASS} sm:mt-6`}
                  >
                    <X size={16} strokeWidth={2} aria-hidden="true" />
                    Retirer
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {consommations.length < CONSOMMATIONS_MAX && (
          <div className="mt-3">
            <Field label="Ajouter un consommable" htmlFor="ajout-consommable">
              <EntityPicker<Consommable>
                id="ajout-consommable"
                path={`${API_LABORATOIRES}/${encodeURIComponent(params.id)}/consommables`}
                value={null}
                onChange={(_, c) => c && ajouter(c)}
                toOption={(c) => ({ id: c.id, primary: c.designation, secondary: `${formatQuantite(c.stock, c.unite)} en stock` })}
                emptyLabel="Facultatif"
                searchLabel="Rechercher un consommable"
                searchPlaceholder="Désignation…"
                itemLabel="consommable(s)"
                noItemsLabel="Aucun consommable dans ce laboratoire."
                disabled={submitting}
              />
            </Field>
          </div>
        )}

        <div className="mt-6">
          <Field label="Observations" htmlFor="observations">
            <textarea rows={3} maxLength={OBSERVATIONS_SEANCE_MAX} disabled={submitting} {...champ("observations")} />
          </Field>
        </div>
        <FormFooter
          validationError=""
          apiError={messageEcriture(error, envoi.protege())}
          submitting={submitting}
          submitLabel="Enregistrer la séance"
          onCancel={() => router.push(retour)}
        />
      </Formulaire>
    </div>
  );
}
