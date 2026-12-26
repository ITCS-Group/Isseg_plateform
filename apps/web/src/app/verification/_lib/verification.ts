export const PAGE_VERIFICATION = "/verification";

export const LONGUEUR_CODE = 32;

/** Code lu dans la saisie : seul, ou à la fin du lien imprimé sous le QR code. */
export const lireCode = (saisie: string): string | null =>
  saisie.trim().match(/(?:^|\/)([A-Za-z0-9_-]{32})\/?$/)?.[1] ?? null;

/** Le calcul d'empreinte n'existe que sur une page en HTTPS (ou sur localhost). */
export const comparaisonPossible = () => typeof crypto !== "undefined" && !!crypto.subtle;

/** Empreinte SHA-256 d'un fichier, calculée dans le navigateur : le fichier ne quitte pas l'appareil. */
export async function empreinte(fichier: File): Promise<string> {
  const condense = await crypto.subtle.digest("SHA-256", await fichier.arrayBuffer());
  return Array.from(new Uint8Array(condense), (o) => o.toString(16).padStart(2, "0")).join("");
}
