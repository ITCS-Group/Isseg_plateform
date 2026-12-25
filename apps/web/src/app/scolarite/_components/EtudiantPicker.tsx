"use client";

import type { EtudiantListItem } from "@/lib/types/inscriptions";
import { EntityPicker, type PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";

export interface EtudiantOption extends PickerOption {
  matricule: string | null;
}

const etudiantOption = (e: EtudiantListItem): EtudiantOption => ({
  id: e.id,
  primary: `${e.prenom} ${e.nom}`,
  secondary: e.matricule ?? "sans matricule",
  matricule: e.matricule,
});

/** Choix d'un étudiant pour une démarche que l'API rattache à son matricule. */
export function EtudiantPicker({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: EtudiantOption | null;
  onChange: (etudiant: EtudiantOption | null) => void;
  disabled?: boolean;
}) {
  return (
    <>
      <EntityPicker<EtudiantListItem>
        id={id}
        path="/etudiants"
        value={value}
        onChange={(option) => onChange(option as EtudiantOption | null)}
        toOption={etudiantOption}
        emptyLabel="Aucun étudiant choisi"
        searchLabel="Rechercher un étudiant par nom, prénom, matricule ou INE"
        itemLabel="étudiant(s)"
        noItemsLabel="Aucun étudiant enregistré."
        disabled={disabled}
      />
      {value && !value.matricule && (
        <p className="mt-1 text-xs text-status-red" role="alert">
          Cet étudiant n&rsquo;a pas de matricule ISSEG. Il est attribué à l&rsquo;inscription.
        </p>
      )}
    </>
  );
}
