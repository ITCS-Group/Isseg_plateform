export const PAGE_VERIFICATION = "/verification";

export const LONGUEUR_CODE = 32;

/** Code lu dans la saisie : seul, ou à la fin du lien imprimé sous le QR code. */
export const lireCode = (saisie: string): string | null =>
  saisie.trim().match(/(?:^|\/)([A-Za-z0-9_-]{32})\/?$/)?.[1] ?? null;

/** Numéro d'un document officiel : préfixe, année, séquence (`formaterNumero`, API). */
const FORME_NUMERO = /^[A-Z0-9][A-Z0-9-]*-\d{4}-\d{3,}$/i;

/** Pourquoi la saisie ne peut pas être vérifiée ; à n'appeler que si `lireCode` renvoie null. */
export const erreurSaisie = (saisie: string): string =>
  FORME_NUMERO.test(saisie.trim())
    ? `Vous avez saisi le numéro du document. Pour le vérifier, il faut le code de ${LONGUEUR_CODE} caractères : c'est la fin du lien écrit à côté du QR code.`
    : `Ce code n'est pas complet : il compte ${LONGUEUR_CODE} caractères, sans espace.`;

/** Le calcul d'empreinte n'existe que sur une page en HTTPS (ou sur localhost). */
export const comparaisonPossible = () => typeof crypto !== "undefined" && !!crypto.subtle;

/** Empreinte SHA-256 d'un fichier, calculée dans le navigateur : le fichier ne quitte pas l'appareil. */
export async function empreinte(fichier: File): Promise<string> {
  const condense = await crypto.subtle.digest("SHA-256", await fichier.arrayBuffer());
  return Array.from(new Uint8Array(condense), (o) => o.toString(16).padStart(2, "0")).join("");
}
