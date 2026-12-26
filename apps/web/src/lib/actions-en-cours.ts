/**
 * Actions envoyées à l'API et pas encore terminées (écritures, téléchargements).
 *
 * Suivies au point de passage commun des appels, pour que chaque bouton de la
 * plateforme montre que son action est partie, sans code dans chaque écran :
 * le bouton cliqué reçoit l'attribut `data-en-cours` (style dans globals.css) et
 * une barre s'affiche en haut de la page (IndicateurActions).
 */

/** Une action lancée plus tard qu'après ce délai ne vient plus du dernier clic. */
const DELAI_CLIC_MS = 1000;

let enCours = 0;
let bouton: HTMLElement | null = null;
/** Dernier clic, ou fin de la dernière action : un dépôt de fichier est suivi d'un envoi. */
let dernierInstant = -Infinity;
/** Nombre d'actions en cours par bouton. */
const marques = new Map<HTMLElement, number>();
const abonnes = new Set<() => void>();

export const actionEnCours = () => enCours > 0;

export function sAbonner(abonne: () => void): () => void {
  abonnes.add(abonne);
  return () => void abonnes.delete(abonne);
}

/** Retient le bouton cliqué, sauf dans une zone qui montre déjà ses propres attentes. */
export function noterClic(cible: Element | null): void {
  const clique = cible?.closest<HTMLElement>("button") ?? null;
  bouton = clique?.closest("[data-sans-indicateur]") ? null : clique;
  dernierInstant = performance.now();
}

/** Suit une action jusqu'à sa fin, réussie ou non. */
export async function suivreAction<T>(action: () => Promise<T>): Promise<T> {
  const marque = performance.now() - dernierInstant < DELAI_CLIC_MS ? bouton : null;
  if (marque) {
    marques.set(marque, (marques.get(marque) ?? 0) + 1);
    marque.setAttribute("data-en-cours", marque.innerText.trim() ? "texte" : "icone");
  }
  enCours += 1;
  abonnes.forEach((abonne) => abonne());
  try {
    return await action();
  } finally {
    enCours -= 1;
    dernierInstant = performance.now();
    if (marque) {
      const reste = (marques.get(marque) ?? 1) - 1;
      if (reste > 0) marques.set(marque, reste);
      else {
        marques.delete(marque);
        marque.removeAttribute("data-en-cours");
      }
    }
    abonnes.forEach((abonne) => abonne());
  }
}
