import { useEffect } from "react";

/**
 * Reprend ce qui a été tapé (ou rempli par le navigateur) avant la fin du chargement.
 * La page arrive déjà affichée : sur un réseau lent, on écrit avant que le script ne
 * réponde. Sans cette reprise, l'état reste vide et le champ s'efface au premier rendu.
 * Utile seulement aux pages affichées sans attendre la session.
 */
export function useSaisieAnticipee(champs: Record<string, (valeur: string) => void>) {
  useEffect(() => {
    for (const [id, reprendre] of Object.entries(champs)) {
      const champ = document.getElementById(id);
      if (champ instanceof HTMLInputElement && champ.value) reprendre(champ.value);
    }
    // Au montage seulement : ensuite, la saisie passe par onChange.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
