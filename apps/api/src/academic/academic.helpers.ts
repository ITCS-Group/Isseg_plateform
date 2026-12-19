/**
 * Détails d'audit d'une modification de référentiel : noms des champs
 * modifiés, valeur avant et valeur après (REGLES_IMPLEMENTATION § 3.5 —
 * historisation des données académiques).
 *
 * Seules les clés réellement fournies (`!== undefined`) sont retenues. Les
 * dates sont converties en chaînes ISO : `AuditService` parcourt les objets
 * clé par clé et transformerait une `Date` en objet vide.
 */
export function detailsModification(
  avant: Record<string, unknown>,
  modifications: Record<string, unknown>,
): { champsModifies: string[]; avant: Record<string, unknown>; apres: Record<string, unknown> } {
  const champsModifies = Object.keys(modifications).filter(
    (cle) => modifications[cle] !== undefined,
  );

  const avantRetenu: Record<string, unknown> = {};
  const apresRetenu: Record<string, unknown> = {};
  for (const cle of champsModifies) {
    avantRetenu[cle] = versValeurAuditable(avant[cle]);
    apresRetenu[cle] = versValeurAuditable(modifications[cle]);
  }

  return { champsModifies, avant: avantRetenu, apres: apresRetenu };
}

function versValeurAuditable(valeur: unknown): unknown {
  if (valeur instanceof Date) return valeur.toISOString();
  return valeur ?? null;
}

/** Méta de pagination commune aux listes des référentiels. */
export function metaPagination(
  total: number,
  page: number,
  limit: number,
): { total: number; page: number; limit: number; totalPages: number } {
  return { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}
