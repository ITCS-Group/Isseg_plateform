/** Chaîne décimale en centièmes entiers : « 12.5 » vaut 1250. */
function centiemes(valeur: string): bigint {
  const [entier, decimales = ""] = valeur.split(".");
  return BigInt(entier + decimales.padEnd(2, "0"));
}

/** Total des lignes, chacune arrondie au centime comme dans l'API, sans nombre flottant. */
export function totalDevis(lignes: { quantite: string; prixUnitaire: string }[]): string {
  const total = lignes.reduce(
    (somme, l) => somme + (centiemes(l.quantite) * centiemes(l.prixUnitaire) + BigInt(50)) / BigInt(100),
    BigInt(0),
  );
  const texte = total.toString().padStart(3, "0");
  return `${texte.slice(0, -2)}.${texte.slice(-2)}`;
}
