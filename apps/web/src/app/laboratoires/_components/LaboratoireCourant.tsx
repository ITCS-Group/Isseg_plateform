"use client";

import { createContext, useContext } from "react";
import type { LaboratoireDetail } from "@/lib/types/laboratoires";

interface Courant {
  laboratoire: LaboratoireDetail;
  /** Après une saisie : les compteurs de l'en-tête changent. */
  recharger: () => void;
}

const Contexte = createContext<Courant | null>(null);
export const LaboratoireCourant = Contexte.Provider;

/** Laboratoire chargé une seule fois par l'en-tête commun à ses onglets. */
export function useLaboratoire(): Courant {
  const courant = useContext(Contexte);
  if (!courant) throw new Error("useLaboratoire s'utilise dans les onglets d'un laboratoire");
  return courant;
}
