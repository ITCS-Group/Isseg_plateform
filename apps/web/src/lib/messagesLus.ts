/**
 * Des messages viennent d'être lus : le compteur du menu et la cloche se
 * remettent à jour sans attendre leur prochaine interrogation.
 */
const EVENEMENT = "isseg:messages-lus";

export const signalerMessagesLus = () => window.dispatchEvent(new Event(EVENEMENT));

export function surMessagesLus(action: () => void): () => void {
  window.addEventListener(EVENEMENT, action);
  return () => window.removeEventListener(EVENEMENT, action);
}
