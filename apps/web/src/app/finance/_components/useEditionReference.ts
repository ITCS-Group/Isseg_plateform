"use client";

import { useState } from "react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { champsChanges, type ContenuReference } from "../_lib/types-depense";

/** Modification et retrait d'un type de dépense ou d'une pièce exigée (PATCH `chemin`). */
export function useEditionReference(
  element: ContenuReference & { actif: boolean },
  chemin: string,
  onDone: (message: string) => void,
) {
  const { submitting, error, run, reset } = useSubmit();
  /** Contenu tel qu'à l'ouverture du formulaire. */
  const [initial, setInitial] = useState<ContenuReference | null>(null);

  async function envoyer(corps: object, message: string) {
    if (!(await run(chemin, "PATCH", corps))) return;
    setInitial(null);
    onDone(message);
  }

  return {
    initial,
    submitting,
    error,
    ouvrir: () => {
      reset();
      setInitial(element);
    },
    fermer: () => {
      reset();
      setInitial(null);
    },
    modifier: (contenu: ContenuReference) => {
      if (initial) envoyer(champsChanges(initial, contenu), "Modification enregistrée.");
    },
    basculer: (message: string) => envoyer({ actif: !element.actif }, message),
  };
}
