/**
 * Adresse e-mail acceptée par le worker : forme simple `local@domaine.tld`,
 * sans espace, chevron, virgule, point-virgule ni retour à la ligne, 254
 * caractères au plus. Plus stricte que l'analyseur de nodemailer, elle
 * empêche qu'une valeur ajoute un destinataire ou un en-tête.
 */
const MOTIF_ADRESSE =
  /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;

/** L'adresse relève d'un des domaines, ou d'un de leurs sous-domaines. */
export function releveDunDomaine(
  adresse: string,
  domaines: readonly string[],
): boolean {
  const domaine = adresse.slice(adresse.lastIndexOf('@') + 1).toLowerCase();
  return domaines.some((d) => domaine === d || domaine.endsWith(`.${d}`));
}

export function estAdresseEmailValide(valeur: unknown): valeur is string {
  return (
    typeof valeur === 'string' &&
    valeur.length <= 254 &&
    MOTIF_ADRESSE.test(valeur)
  );
}
