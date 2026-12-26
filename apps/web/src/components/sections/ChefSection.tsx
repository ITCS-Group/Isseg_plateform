"use client";

import { useState, type FormEvent } from "react";
import { ConfirmPanel } from "@/app/admin/referentiels/_components/ConfirmPanel";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import {
  DANGER_BUTTON_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/app/bibliotheque/_components/ui";
import { ChoixPersonnel, type PersonneChoisie } from "@/app/pedagogie/_components/ChoixPersonnel";
import type { SectionAcademique } from "@/lib/types/sections";

interface ChefSectionProps {
  section: SectionAcademique;
  /** `false` : lecture seule. */
  gestion: boolean;
  onChange: (section: SectionAcademique, message: string) => void;
}

/** Désignation et retrait du chef — PUT et DELETE /sections/:id/chef-section. */
export function ChefSection({ section, gestion, onChange }: ChefSectionProps) {
  const chef = section.chefSection;
  const { submitting, error, run, reset } = useSubmit();
  const [mode, setMode] = useState<"" | "choix" | "retrait">("");
  const [personne, setPersonne] = useState<PersonneChoisie | null>(null);
  const chemin = `/sections/${section.id}/chef-section`;

  function ouvrir(suivant: typeof mode) {
    reset();
    setPersonne(null);
    setMode(suivant);
  }

  async function designer(e: FormEvent) {
    e.preventDefault();
    if (!personne) return;
    const maj = await run<SectionAcademique>(chemin, "PUT", { personnelId: personne.id });
    if (!maj) return;
    setMode("");
    onChange(maj, `${personne.prenom} ${personne.nom} est désormais chef de cette section.`);
  }

  async function retirer() {
    const maj = await run<SectionAcademique>(chemin, "DELETE");
    if (!maj) return;
    setMode("");
    onChange(maj, "La section n'a plus de chef.");
  }

  return (
    <section
      aria-labelledby="titre-chef"
      className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
    >
      <h2 id="titre-chef" className="text-base font-semibold text-navy">
        Chef de section
      </h2>
      <p className="mt-1 break-words text-sm text-navy">
        {chef ? `${chef.prenom} ${chef.nom}` : "Aucun chef désigné : personne ne valide les notes de cette section."}
      </p>

      {gestion && mode === "" && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          {section.actif && (
            <button type="button" onClick={() => ouvrir("choix")} className={SECONDARY_BUTTON_CLASS}>
              {chef ? "Changer de chef" : "Désigner un chef"}
            </button>
          )}
          {chef && (
            <button type="button" onClick={() => ouvrir("retrait")} className={DANGER_BUTTON_CLASS}>
              Retirer le chef
            </button>
          )}
        </div>
      )}

      {mode === "choix" && (
        <form onSubmit={designer} className="mt-4 rounded-xl border border-navy/10 bg-page p-4">
          <ChoixPersonnel
            id="chef"
            label="Nouveau chef de section"
            value={personne}
            onChange={setPersonne}
            disabled={submitting}
          />
          <p className="mt-3 text-sm text-navy/70">
            {chef && `${chef.prenom} ${chef.nom} n'aura plus accès à la section. `}
            La personne choisie a aussi besoin du rôle CHEF_SECTION, que l&rsquo;administrateur donne dans les
            paramètres des utilisateurs.
          </p>
          {error && <ErrorState message={error} />}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button type="submit" disabled={!personne || submitting} className={PRIMARY_BUTTON_CLASS}>
              {submitting ? "Enregistrement…" : "Désigner cette personne"}
            </button>
            <button type="button" onClick={() => ouvrir("")} disabled={submitting} className={SECONDARY_BUTTON_CLASS}>
              Annuler
            </button>
          </div>
        </form>
      )}

      {mode === "retrait" && chef && (
        <>
          <ConfirmPanel
            id="retrait-chef"
            tone="danger"
            title={`Retirer ${chef.prenom} ${chef.nom} ?`}
            confirmLabel="Retirer le chef de section"
            pendingLabel="Retrait…"
            pending={submitting}
            onConfirm={retirer}
            onCancel={() => ouvrir("")}
          >
            Les notes qui attendent la validation de la section resteront en attente jusqu&rsquo;à la désignation
            d&rsquo;un nouveau chef.
          </ConfirmPanel>
          {error && <ErrorState message={error} />}
        </>
      )}
    </section>
  );
}
