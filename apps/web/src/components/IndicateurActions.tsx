"use client";

import { useEffect, useState } from "react";
import { actionEnCours, noterClic, sAbonner } from "@/lib/actions-en-cours";

/** Une action plus rapide que ce délai ne fait pas clignoter la barre. */
const DELAI_AFFICHAGE_MS = 200;

/** Barre en haut de la page tant qu'une action envoyée à l'API n'est pas terminée. */
export function IndicateurActions() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    const suivre = () => {
      clearTimeout(minuterie);
      if (actionEnCours()) minuterie = setTimeout(() => setVisible(true), DELAI_AFFICHAGE_MS);
      else setVisible(false);
    };
    const clic = (e: MouseEvent) => noterClic(e.target as Element | null);
    // Envoi par la touche Entrée : le bouton concerné est celui du formulaire.
    const envoi = (e: SubmitEvent) => noterClic(e.submitter);

    const seDesabonner = sAbonner(suivre);
    document.addEventListener("click", clic, true);
    document.addEventListener("submit", envoi, true);
    return () => {
      clearTimeout(minuterie);
      seDesabonner();
      document.removeEventListener("click", clic, true);
      document.removeEventListener("submit", envoi, true);
    };
  }, []);

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-0 z-[60]">
      {visible && (
        <div className="h-1 overflow-hidden bg-gold/20">
          <div className="barre-action h-full w-1/3 bg-gold" />
          <span className="sr-only">Action en cours…</span>
        </div>
      )}
    </div>
  );
}
