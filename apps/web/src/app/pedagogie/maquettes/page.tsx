"use client";

import { useState, type FormEvent } from "react";
import { EntityPicker, type PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { Field, INPUT_CLASS, SECONDARY_BUTTON_CLASS, StatusBadge } from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { ClasseResponseDto } from "@/lib/types/referentiels";
import type { MaquetteCours } from "@/lib/types/regles-calcul";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { nombre, VALEUR_MAX } from "../_lib/regles-calcul";
import { Formulaire } from "@/components/formulaire/Formulaire";

/** Un cours de la classe ; il s'enregistre seul — PUT /maquettes-cours/:coursClasseId. */
function LigneCours({ cours, onChange }: { cours: MaquetteCours; onChange: (m: MaquetteCours) => void }) {
  const { accessToken } = useAuthStore();
  const [coefficient, setCoefficient] = useState(String(cours.coefficient ?? ""));
  const [credits, setCredits] = useState(String(cours.credits ?? ""));
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [enregistre, setEnregistre] = useState(false);
  const id = cours.coursClasseId;
  const change =
    coefficient !== "" &&
    credits !== "" &&
    (Number(coefficient) !== cours.coefficient || Number(credits) !== cours.credits);

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    setEnvoi(true);
    setErreur("");
    try {
      const body = { coefficient: Number(coefficient), credits: Number(credits) };
      onChange(await apiFetch<MaquetteCours>(`/maquettes-cours/${id}`, { method: "PUT", token: accessToken, body }));
      setEnregistre(true);
    } catch (err) {
      setErreur(mutationErrorMessage(err));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <li className="rounded-2xl border border-navy/10 bg-white p-4">
      <Formulaire
        onSubmit={enregistrer}
        onChange={() => setEnregistre(false)}
        aria-label={cours.titre}
        className="grid grid-cols-2 gap-3 lg:grid-cols-[1fr_8rem_8rem_auto] lg:items-end"
      >
        <div className="col-span-2 min-w-0 lg:col-span-1 lg:self-center">
          <p className="break-words text-sm font-medium text-navy">{cours.titre}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-navy/60">
            <span className="break-all font-mono">{cours.codeCours}</span>
            {cours.coefficient === null && (
              <StatusBadge label="À saisir" className="bg-status-orange/10 text-status-orange" />
            )}
          </p>
        </div>
        <Field label="Coefficient" htmlFor={`coef-${id}`}>
          <input
            id={`coef-${id}`}
            type="number"
            required
            min={0.001}
            max={VALEUR_MAX}
            step={0.001}
            inputMode="decimal"
            value={coefficient}
            onChange={(e) => setCoefficient(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Crédits" htmlFor={`credits-${id}`}>
          <input
            id={`credits-${id}`}
            type="number"
            required
            min={0}
            max={VALEUR_MAX}
            step={1}
            inputMode="numeric"
            value={credits}
            onChange={(e) => setCredits(e.target.value)}
            className={INPUT_CLASS}
          />
        </Field>
        <button
          type="submit"
          disabled={!change || envoi}
          aria-label={`Enregistrer ${cours.titre}`}
          className={`${SECONDARY_BUTTON_CLASS} col-span-2 lg:col-span-1`}
        >
          {envoi ? "Envoi…" : enregistre ? "Enregistré" : "Enregistrer"}
        </button>
      </Formulaire>
      {erreur && <ErrorState message={erreur} />}
    </li>
  );
}

function CoursDeLaClasse({ classeId }: { classeId: string }) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, refetch } = usePaginatedFetch<MaquetteCours>("/maquettes-cours", {
    token: accessToken,
    limit: 100,
    params: { classeId },
    enabled: !!accessToken,
  });
  const [maj, setMaj] = useState<Record<string, MaquetteCours>>({});
  const cours = data?.map((c) => maj[c.coursClasseId] ?? c);

  if (status === "loading") return <LoadingState label="Chargement des cours…" />;
  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!cours?.length) return <EmptyState message="Aucun cours n'est rattaché à cette classe." />;

  const manquants = cours.filter((c) => c.credits === null).length;
  return (
    <>
      <p className="mt-6 text-sm text-navy" role="status">
        {cours.length} cours, {nombre(cours.reduce((s, c) => s + (c.credits ?? 0), 0))} crédits au total
        {manquants > 0 && `, ${manquants} cours à compléter`}.
      </p>
      <ul className="mt-3 space-y-3">
        {cours.map((c) => (
          <LigneCours
            key={c.coursClasseId}
            cours={c}
            onChange={(m) => setMaj((avant) => ({ ...avant, [m.coursClasseId]: m }))}
          />
        ))}
      </ul>
      {meta && meta.total > cours.length && (
        <p className="mt-3 text-sm text-status-orange">
          Seuls les {cours.length} premiers cours sur {meta.total} sont affichés.
        </p>
      )}
    </>
  );
}

/** Coefficient et crédits des cours d'une classe. */
export default function MaquettesPage() {
  const [classe, setClasse] = useState<PickerOption | null>(null);
  return (
    <div>
      <PageHeader
        title="Maquettes des cours"
        description="Coefficient de chaque cours dans la moyenne générale et crédits acquis quand il est validé."
      />
      <div className="mt-6">
        <Field
          label="Classe"
          htmlFor="classe"
          hint="Une modification s'applique aussitôt aux résultats déjà calculés de la classe."
        >
          <EntityPicker<ClasseResponseDto>
            id="classe"
            path="/classes"
            value={classe}
            onChange={setClasse}
            toOption={(c) => ({ id: c.id, primary: c.libelle, secondary: `${c.filiere.nom} (${c.codeClasse})` })}
            emptyLabel="Aucune classe choisie"
            searchLabel="Rechercher une classe par code ou par libellé"
            itemLabel="classe(s)"
            noItemsLabel="Aucune classe enregistrée."
          />
        </Field>
      </div>
      {classe && <CoursDeLaClasse key={classe.id} classeId={classe.id} />}
    </div>
  );
}
