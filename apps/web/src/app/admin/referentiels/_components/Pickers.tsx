"use client";

import type { DepartementResponseDto, FiliereResponseDto } from "@/lib/types/referentiels";
import type { SectionAcademique } from "@/lib/types/sections";
import { EntityPicker, type PickerOption } from "./EntityPicker";

interface PickerProps {
  id: string;
  value: PickerOption | null;
  onChange: (value: PickerOption | null) => void;
  emptyLabel: string;
  allowClear?: boolean;
  clearLabel?: string;
  disabled?: boolean;
}

function departementOption(d: DepartementResponseDto): PickerOption {
  return { id: d.id, primary: d.code, secondary: d.nom };
}

function filiereOption(f: FiliereResponseDto): PickerOption {
  return {
    id: f.id,
    primary: f.code,
    secondary: f.departement ? `${f.nom} (${f.departement.code})` : f.nom,
  };
}

/** Sélecteur de département — GET /departements (recherche `q`, paginé). */
export function DepartementPicker(props: PickerProps) {
  return (
    <EntityPicker<DepartementResponseDto>
      {...props}
      path="/departements"
      toOption={departementOption}
      searchLabel="Rechercher un département par code ou par nom"
      itemLabel="département(s)"
      noItemsLabel="Aucun département enregistré."
    />
  );
}

export const sectionOption = (s: SectionAcademique): PickerOption => ({
  id: s.id,
  primary: s.code,
  secondary: s.libelle,
});

/** Sélecteur de section active d'un département — GET /sections (recherche `q`, paginé). */
export function SectionPicker({ departementId, ...props }: PickerProps & { departementId: string }) {
  return (
    <EntityPicker<SectionAcademique>
      {...props}
      path="/sections"
      filtres={{ departementId, actif: "true" }}
      toOption={sectionOption}
      searchLabel="Rechercher une section par code ou par libellé"
      itemLabel="section(s)"
      noItemsLabel="Aucune section active dans ce département."
    />
  );
}

/** Sélecteur de filière — GET /filieres (recherche `q`, paginé). */
export function FilierePicker(props: PickerProps) {
  return (
    <EntityPicker<FiliereResponseDto>
      {...props}
      path="/filieres"
      toOption={filiereOption}
      searchLabel="Rechercher une filière par code ou par nom"
      itemLabel="filière(s)"
      noItemsLabel="Aucune filière enregistrée."
    />
  );
}
