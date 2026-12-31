import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { dateFr, versDate, versIso } from '../emploi-du-temps/horaires';

/** Attente d'un verrou de ligne : mêmes délais que les autres écritures concurrentes. */
export const OPTIONS_TX = { timeout: 10_000, maxWait: 5_000 };
export const CLE_DEJA_UTILISEE = 'Clé d’idempotence déjà utilisée pour une autre saisie';

/** Une saisie constate un fait : elle ne porte jamais une date à venir (jour de Conakry, UTC). */
export function dateConstatee(iso: string): Date {
  if (iso > versIso(new Date())) throw new BadRequestException(`Le ${dateFr(iso)} est à venir`);
  return versDate(iso);
}

export function quantitePositive(valeur: string): Prisma.Decimal {
  const quantite = new Prisma.Decimal(valeur);
  if (quantite.lte(0)) throw new BadRequestException('La quantité doit être strictement positive');
  return quantite;
}

export function filtrePeriode(du?: string, au?: string): { date?: Prisma.DateTimeFilter } {
  if (du && au && du > au) throw new BadRequestException('La fin de la période doit suivre son début');
  if (!du && !au) return {};
  return { date: { ...(du ? { gte: versDate(du) } : {}), ...(au ? { lte: versDate(au) } : {}) } };
}

/**
 * Création protégée par la clé du client : après une coupure du réseau, le même
 * envoi rend la première saisie au lieu d'en ajouter une. L'unicité de la clé en
 * base départage deux envois simultanés.
 */
export async function sansDoublon<T>(
  cle: string | undefined,
  rejouer: (cle: string) => Promise<T | null>,
  creer: () => Promise<T>,
): Promise<T> {
  if (!cle) return creer();
  const existant = await rejouer(cle);
  if (existant) return existant;
  try {
    return await creer();
  } catch (erreur) {
    if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
      const premier = await rejouer(cle);
      if (premier) return premier;
    }
    throw erreur;
  }
}
