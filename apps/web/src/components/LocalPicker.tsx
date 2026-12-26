"use client";

import { EntityPicker, type PickerOption } from "@/app/admin/referentiels/_components/EntityPicker";

/** Miroir de LocalResumeDto : le local tel que l'API le joint aux demandes de travaux et aux groupes électrogènes. */
export interface LocalResume {
  id: string;
  code: string;
  libelle: string;
  batiment: string;
}

/** Local en service du référentiel — GET /locaux, ouvert à tout compte connecté. */
export function LocalPicker(props: {
  id: string;
  value: PickerOption | null;
  onChange: (value: PickerOption | null) => void;
  emptyLabel: string;
  disabled?: boolean;
}) {
  return (
    <EntityPicker<LocalResume>
      {...props}
      path="/locaux"
      filtres={{ actif: "true" }}
      toOption={(l) => ({ id: l.id, primary: l.code, secondary: `${l.libelle}, ${l.batiment}` })}
      searchLabel="Rechercher un local par code, libellé ou bâtiment"
      searchPlaceholder="Code, libellé ou bâtiment…"
      itemLabel="local(aux)"
      noItemsLabel="Aucun local enregistré."
      allowClear
    />
  );
}
