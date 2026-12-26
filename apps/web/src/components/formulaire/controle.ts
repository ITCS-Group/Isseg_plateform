/** Champ refusé avant l'envoi. */
export interface ErreurChamp {
  /** `id` du champ, celui que porte aussi son étiquette. */
  id: string;
  message: string;
  element: HTMLElement;
}

type Champ = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const dateFr = (iso: string) => {
  const [jour] = iso.split("T");
  return /^\d{4}-\d{2}-\d{2}$/.test(jour) ? jour.split("-").reverse().join("/") : iso;
};

function messageManquant(champ: Champ): string {
  if (champ instanceof HTMLSelectElement) return "Faites un choix dans la liste.";
  if (champ.type === "file") return "Choisissez un fichier.";
  if (champ.type === "checkbox") return "Cochez cette case pour continuer.";
  if (champ.type === "radio") return "Choisissez une réponse.";
  return "Ce champ est obligatoire.";
}

/**
 * Message en français d'un champ mal rempli, ou chaîne vide. Reprend les règles
 * déjà posées sur le champ (`required`, `minLength`, `pattern`, `min`…) ; un
 * texte fait d'espaces compte comme vide.
 */
export function messageChamp(champ: Champ): string {
  if (!champ.willValidate) {
    // Liste encore en chargement ou en échec : sans ce message, l'envoi ne ferait rien.
    const attendu = champ.required && champ.disabled && !champ.value;
    return attendu ? "Ce choix n'est pas encore disponible." : "";
  }
  const { validity: v } = champ;
  const texte = champ instanceof HTMLTextAreaElement || (champ instanceof HTMLInputElement && champ.type !== "file");
  const valeur = texte ? champ.value.trim() : champ.value;

  if (v.badInput) return champ.type === "number" ? "Nombre attendu." : "Date incomplète ou inexistante.";
  if (v.valueMissing || (champ.required && texte && !valeur)) return messageManquant(champ);
  if (v.customError) return champ.validationMessage;
  if (v.typeMismatch) {
    return champ.type === "email"
      ? "Adresse e-mail incomplète. Exemple : prenom.nom@isseg.edu.gn"
      : "Adresse incomplète. Exemple : https://www.exemple.org";
  }
  if (v.patternMismatch) return champ.title ? `Format attendu : ${champ.title}` : "Ce format n'est pas accepté.";
  if (texte && valeur && champ.minLength > 0 && valeur.length < champ.minLength) {
    return `Au moins ${champ.minLength} caractères (${valeur.length} pour l'instant).`;
  }
  if (champ instanceof HTMLInputElement) {
    const date = champ.type === "date" || champ.type === "datetime-local";
    if (v.rangeUnderflow) return date ? `Au plus tôt le ${dateFr(champ.min)}.` : `Au moins ${champ.min}.`;
    if (v.rangeOverflow) return date ? `Au plus tard le ${dateFr(champ.max)}.` : `Au plus ${champ.max}.`;
    if (v.stepMismatch) return "Nombre trop précis ou non entier.";
  }
  return "";
}

/** Champs mal remplis d'un formulaire, dans l'ordre de l'écran. */
export function controler(formulaire: HTMLFormElement): ErreurChamp[] {
  const erreurs: ErreurChamp[] = [];
  const elements = formulaire.querySelectorAll<HTMLElement>("input, select, textarea, [data-exigence]");
  for (const element of Array.from(elements)) {
    if (element.dataset.exigence) {
      const id = element.dataset.pour ?? "";
      const cible = document.getElementById(id) ?? element;
      erreurs.push({ id, message: element.dataset.exigence, element: cible });
      continue;
    }
    const champ = element as Champ;
    const message = messageChamp(champ);
    if (!message) continue;
    const id = champ.id || champ.name;
    // Un groupe de boutons radio ne donne qu'une erreur.
    if (!erreurs.some((e) => e.id === id)) erreurs.push({ id, message, element: champ });
  }
  return erreurs;
}
