import { Prisma } from '@prisma/client';

/**
 * Sous-requête : identifiants des étudiants dont le nom, le prénom, le
 * matricule ou l'INE contient `texte` (casse ignorée).
 *
 * En SQL plutôt qu'en filtre Prisma : un seul `OR` sur `Etudiant` et
 * `Utilisateur` oblige PostgreSQL à lire les deux tables en entier. Séparée par
 * table et réunie par `UNION`, chaque moitié utilise son index trigramme.
 *
 * Même motif que le `contains` de Prisma : `%` et `_` y sont aussi des jokers.
 */
export function etudiantsContenant(texte: string): Prisma.Sql {
  const motif = `%${texte}%`;
  return Prisma.sql`
    SELECT "id" FROM "Etudiant"
    WHERE "matriculeUnique" ILIKE ${motif} OR "ine" ILIKE ${motif}
    UNION
    SELECT etu."id" FROM "Utilisateur" uti
    JOIN "Etudiant" etu ON etu."userId" = uti."id"
    WHERE uti."nom" ILIKE ${motif} OR uti."prenom" ILIKE ${motif}`;
}
