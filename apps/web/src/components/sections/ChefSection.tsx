"use client";

import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { DesignationChef } from "@/components/DesignationChef";
import type { SectionAcademique } from "@/lib/types/sections";

interface ChefSectionProps {
  section: SectionAcademique;
  /** `false` : lecture seule. */
  gestion: boolean;
  onChange: (section: SectionAcademique, message: string) => void;
}

/** Désignation et retrait du chef — PUT et DELETE /sections/:id/chef-section. */
export function ChefSection({ section, gestion, onChange }: ChefSectionProps) {
  const { submitting, error, run, reset } = useSubmit();
  const chef = section.chefSection && `${section.chefSection.prenom} ${section.chefSection.nom}`;
  const chemin = `/sections/${section.id}/chef-section`;

  function terminer(maj: SectionAcademique | null, message: string) {
    if (maj) onChange(maj, message);
    return maj !== null;
  }

  return (
    <DesignationChef
      id="chef"
      titre="Chef de section"
      etat={chef ?? "Aucun chef désigné : personne ne valide les notes de cette section."}
      enPlace={!!chef}
      gestion={gestion}
      peutDesigner={section.actif}
      textes={{
        designer: "Désigner un chef",
        changer: "Changer de chef",
        choix: "Nouveau chef de section",
        note: `${chef ? `${chef} n'aura plus accès à la section. ` : ""}La personne choisie a aussi besoin du rôle CHEF_SECTION, que l'administrateur donne dans les paramètres des utilisateurs.`,
        retirer: "Retirer le chef",
        titreRetrait: `Retirer ${chef} ?`,
        noteRetrait:
          "Les notes qui attendent la validation de la section resteront en attente jusqu'à la désignation d'un nouveau chef.",
        confirmerRetrait: "Retirer le chef de section",
      }}
      submitting={submitting}
      error={error}
      reset={reset}
      onDesigner={async (p) =>
        terminer(
          await run<SectionAcademique>(chemin, "PUT", { personnelId: p.id }),
          `${p.prenom} ${p.nom} est désormais chef de cette section.`,
        )
      }
      onRetirer={async () => terminer(await run<SectionAcademique>(chemin, "DELETE"), "La section n'a plus de chef.")}
    />
  );
}
