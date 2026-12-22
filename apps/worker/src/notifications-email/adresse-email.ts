/**
 * Adresse e-mail acceptée par le worker : forme simple `local@domaine.tld`,
 * sans espace, chevron, virgule, point-virgule ni retour à la ligne, 254
 * caractères au plus. Plus stricte que l'analyseur de nodemailer, elle
 * empêche qu'une valeur ajoute un destinataire ou un en-tête.
 */
const MOTIF_ADRESSE =
  /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;

export function estAdresseEmailValide(valeur: unknown): valeur is string {
  return (
    typeof valeur === 'string' &&
    valeur.length <= 254 &&
    MOTIF_ADRESSE.test(valeur)
  );
}
