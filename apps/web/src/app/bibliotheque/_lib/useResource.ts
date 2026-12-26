"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";

export type ResourceStatus = "loading" | "ready" | "error";

/**
 * Chargement d'une ressource unique (fiche détail, statistiques) avec états
 * explicites chargement / prêt / erreur et relance manuelle — pendant non
 * paginé de usePaginatedFetch, limité à l'espace Bibliothèque.
 */
export function useResource<T>(path: string, token: string | null, enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [status, setStatus] = useState<ResourceStatus>("loading");
  const [error, setError] = useState("");
  /** Code HTTP du dernier échec ; null en cas de panne réseau. */
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  /** Dernier appel lancé : sur un réseau lent, une réponse plus ancienne peut arriver après la sienne. */
  const dernierAppel = useRef(0);

  const load = useCallback(async () => {
    if (!token || !enabled) return;
    const appel = ++dernierAppel.current;
    setStatus("loading");
    setError("");
    setErrorStatus(null);
    try {
      const result = await apiFetch<T>(path, { token });
      if (appel !== dernierAppel.current) return;
      setData(result);
      setStatus("ready");
    } catch (e) {
      if (appel !== dernierAppel.current) return;
      setError(e instanceof ApiError ? e.message : "Erreur réseau — vérifiez votre connexion.");
      setErrorStatus(e instanceof ApiError ? e.status : null);
      setStatus("error");
    }
  }, [path, token, enabled]);

  useEffect(() => {
    load();
  }, [load]);

  // `setData` : une action renvoie la ressource à jour, inutile de la relire.
  return { data, status, error, errorStatus, reload: load, setData };
}

/** Message d'erreur lisible pour une mutation (POST/PATCH/DELETE). */
export function mutationErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 403) return `Action non autorisée : ${e.message}`;
    return e.message;
  }
  return "Erreur réseau — vérifiez votre connexion puis réessayez.";
}
