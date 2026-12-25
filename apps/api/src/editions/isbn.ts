/**
 * ISBN-13 sans tiret ni espace, ou `null` s'il est invalide : préfixe 978 ou
 * 979 et clé de contrôle (norme ISO 2108). Le numéro vient du service des
 * Éditions ; la clé évite qu'une faute de frappe soit imprimée sur l'ouvrage.
 */
export function normaliserIsbn(valeur: string): string | null {
  const isbn = valeur.replace(/[\s-]/g, '');
  if (!/^97[89]\d{10}$/.test(isbn)) return null;
  const somme = [...isbn].reduce((total, c, i) => total + Number(c) * (i % 2 === 0 ? 1 : 3), 0);
  return somme % 10 === 0 ? isbn : null;
}
