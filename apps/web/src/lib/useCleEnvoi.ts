import { useRef } from "react";

/**
 * Clé d'idempotence d'un formulaire : la même tant que le contenu ne change
 * pas, pour qu'un renvoi après une coupure réseau rende la première saisie.
 * `undefined` si le navigateur ne sait pas en créer (page servie sans HTTPS).
 */
export function useCleEnvoi() {
  const envoi = useRef<{ contenu: string; cle?: string }>({ contenu: "" });
  return {
    clePour(corps: object): string | undefined {
      const contenu = JSON.stringify(corps);
      if (envoi.current.contenu !== contenu) envoi.current = { contenu, cle: crypto.randomUUID?.() };
      return envoi.current.cle;
    },
    /** Après un envoi réussi : une saisie identique redevient une nouvelle saisie. */
    oublier() {
      envoi.current = { contenu: "" };
    },
    /** Le dernier envoi peut être refait sans risque de doublon. */
    protege: () => !!envoi.current.cle,
  };
}
