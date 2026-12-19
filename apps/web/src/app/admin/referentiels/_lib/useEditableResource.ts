"use client";

import { useCallback, useState } from "react";
import { useResource } from "@/app/bibliotheque/_lib/useResource";

/**
 * Fiche détail d'un référentiel : `useResource` (chargement / erreur / relance)
 * complété d'un `replace` qui substitue la réponse d'une mutation (PATCH,
 * activation) à la donnée affichée — sans second GET, la réponse de l'API
 * contenant déjà l'état à jour. La valeur substituée est liée au chemin : elle
 * est ignorée si la fiche affichée change.
 */
export function useEditableResource<T>(path: string, token: string | null) {
  const { data, status, error, reload } = useResource<T>(path, token);
  const [replaced, setReplaced] = useState<{ path: string; value: T } | null>(null);

  const replace = useCallback((value: T) => setReplaced({ path, value }), [path]);

  const reloadAll = useCallback(() => {
    setReplaced(null);
    void reload();
  }, [reload]);

  const current = replaced && replaced.path === path ? replaced.value : data;

  return { data: current, status, error, reload: reloadAll, replace };
}
