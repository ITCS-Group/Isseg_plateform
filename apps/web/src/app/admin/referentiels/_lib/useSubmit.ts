"use client";

import { useCallback, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";

/**
 * Exécution d'une mutation (POST, PATCH, PUT, DELETE) avec état d'envoi et message
 * d'erreur de l'API conservé tel quel (400, 404, 409 sont rédigés en
 * français par le backend). Renvoie `null` en cas d'échec. Pas de nouvel
 * essai automatique : une écriture de référentiel ne doit partir qu'une fois.
 */
export function useSubmit() {
  const { accessToken } = useAuthStore();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const run = useCallback(
    async <R>(path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body?: unknown): Promise<R | null> => {
      if (!accessToken) return null;
      setSubmitting(true);
      setError("");
      try {
        const result = await apiFetch<R>(path, { method, token: accessToken, body });
        setSubmitting(false);
        return result;
      } catch (e) {
        setError(mutationErrorMessage(e));
        setSubmitting(false);
        return null;
      }
    },
    [accessToken],
  );

  const reset = useCallback(() => setError(""), []);

  return { submitting, error, run, reset };
}
