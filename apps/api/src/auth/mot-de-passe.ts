import * as bcrypt from 'bcrypt';

/**
 * Coût bcrypt commun à toute l'application. `prisma/seed.ts`, livré sans
 * `src/`, en porte une copie : changer les deux ensemble.
 */
export const BCRYPT_ROUNDS = 12;

/**
 * Empreinte d'une valeur aléatoire oubliée, au coût `BCRYPT_ROUNDS`. Comparée
 * quand le compte n'existe pas : sans elle, une réponse plus rapide révélerait
 * quelles adresses ont un compte. Aucun mot de passe connu ne lui correspond.
 */
export const EMPREINTE_FACTICE = '$2b$12$lOKkdmGsqWyNMrjcGnSL/ezDEcFatF7gK9mfaqkHyk18daf99kXVO';

/** Compare toujours une empreinte : celle du compte, sinon la factice. */
export function comparerMotDePasse(
  motDePasse: string,
  compte: { motDePasseHash: string } | null,
): Promise<boolean> {
  return bcrypt.compare(motDePasse, compte?.motDePasseHash ?? EMPREINTE_FACTICE);
}

/** Vrai si l'empreinte a été calculée à un coût inférieur au coût actuel. */
export function empreinteARenforcer(motDePasseHash: string): boolean {
  return bcrypt.getRounds(motDePasseHash) < BCRYPT_ROUNDS;
}
