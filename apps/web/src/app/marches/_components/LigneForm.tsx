"use client";

import { useState, type FormEvent } from "react";
import { FormFooter } from "@/app/admin/referentiels/_components/FormFooter";
import { Field, INPUT_CLASS } from "@/app/bibliotheque/_components/ui";
import { MontantField } from "@/app/finance/_components/MontantField";
import { lireMontant, montantSaisi } from "@/app/finance/_lib/engagements";
import type { ContenuLigne, LignePlan } from "@/lib/types/marches";
import { LIBELLE_MAX, OBJET_MAX, OBSERVATIONS_MAX } from "../_lib/plans";
import { Formulaire } from "@/components/formulaire/Formulaire";

const DATES = [
  { champ: "dateLancementPrevue", label: "Lancement prévu" },
  { champ: "dateAttributionPrevue", label: "Attribution prévue" },
  { champ: "dateFinPrevue", label: "Fin d'exécution prévue" },
] as const;

/**
 * Marché prévu. Types et modes de passation sont en saisie libre tant que
 * l'ISSEG n'en a pas fixé la liste : ceux déjà employés dans le plan sont
 * proposés, pour garder les mêmes mots.
 */
export function LigneForm({
  initial,
  types,
  modes,
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: LignePlan;
  types: string[];
  modes: string[];
  submitting: boolean;
  error: string;
  onSubmit: (contenu: ContenuLigne) => void;
  onCancel: () => void;
}) {
  const cle = initial?.id ?? "nouvelle";
  const [textes, setTextes] = useState({
    objet: initial?.objet ?? "",
    typeMarche: initial?.typeMarche ?? "",
    modePassation: initial?.modePassation ?? "",
    observations: initial?.observations ?? "",
  });
  const [saisie, setSaisie] = useState(initial ? montantSaisi(initial.montantEstime) : "");
  const [dates, setDates] = useState({
    dateLancementPrevue: initial?.dateLancementPrevue ?? "",
    dateAttributionPrevue: initial?.dateAttributionPrevue ?? "",
    dateFinPrevue: initial?.dateFinPrevue ?? "",
  });
  const [manque, setManque] = useState("");

  function controler(montant: string | null): string {
    if (!textes.objet.trim() || !textes.typeMarche.trim() || !textes.modePassation.trim()) {
      return "Indiquez l'objet, le type et le mode de passation.";
    }
    if (!montant) return "Indiquez un montant estimé positif.";
    const saisies = DATES.map((d) => dates[d.champ]).filter(Boolean);
    return saisies.some((d, i) => i > 0 && d < saisies[i - 1])
      ? "Les dates doivent se suivre : lancement, attribution, puis fin d'exécution."
      : "";
  }

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    const montant = lireMontant(saisie);
    const probleme = controler(montant);
    setManque(probleme);
    if (probleme || !montant || submitting) return;
    onSubmit({
      objet: textes.objet.trim(),
      typeMarche: textes.typeMarche.trim(),
      modePassation: textes.modePassation.trim(),
      montantEstime: montant,
      dateLancementPrevue: dates.dateLancementPrevue || null,
      dateAttributionPrevue: dates.dateAttributionPrevue || null,
      dateFinPrevue: dates.dateFinPrevue || null,
      observations: textes.observations.trim() || null,
    });
  }

  const texte = (champ: keyof typeof textes) => ({
    id: `${champ}-${cle}`,
    value: textes[champ],
    onChange: (e: { target: { value: string } }) => setTextes({ ...textes, [champ]: e.target.value }),
    className: INPUT_CLASS,
  });

  return (
    <Formulaire onSubmit={enregistrer} className="mt-3 rounded-xl border border-navy/10 bg-page p-3 md:p-4">
      <fieldset disabled={submitting} className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <Field label="Objet du marché" htmlFor={`objet-${cle}`} required wide>
          <textarea required rows={2} maxLength={OBJET_MAX} {...texte("objet")} />
        </Field>
        <Field label="Type de marché" htmlFor={`typeMarche-${cle}`} required hint="Travaux, fournitures, services…">
          <input required maxLength={LIBELLE_MAX} list={`types-${cle}`} autoComplete="off" {...texte("typeMarche")} />
          <datalist id={`types-${cle}`}>
            {types.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </Field>
        <Field label="Mode de passation" htmlFor={`modePassation-${cle}`} required hint="Appel d'offres, consultation…">
          <input required maxLength={LIBELLE_MAX} list={`modes-${cle}`} autoComplete="off" {...texte("modePassation")} />
          <datalist id={`modes-${cle}`}>
            {modes.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </Field>
        <MontantField id={`montant-${cle}`} label="Montant estimé (GNF)" value={saisie} onChange={setSaisie} />
        {DATES.map(({ champ, label }) => (
          <Field key={champ} label={label} htmlFor={`${champ}-${cle}`}>
            <input
              id={`${champ}-${cle}`}
              type="date"
              value={dates[champ]}
              onChange={(e) => setDates({ ...dates, [champ]: e.target.value })}
              className={INPUT_CLASS}
            />
          </Field>
        ))}
        <Field label="Observations" htmlFor={`observations-${cle}`} wide>
          <textarea rows={2} maxLength={OBSERVATIONS_MAX} {...texte("observations")} />
        </Field>
      </fieldset>
      <FormFooter
        validationError={manque}
        apiError={error}
        submitting={submitting}
        submitLabel={initial ? "Enregistrer" : "Ajouter au plan"}
        onCancel={onCancel}
      />
    </Formulaire>
  );
}
