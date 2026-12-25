/**
 * Dernière ligne d'un message Prisma : la cause. Ce qui précède recopie
 * l'appel, valeurs comprises (noms, e-mails…), et n'a pas sa place dans les
 * journaux.
 */
export function resumePrisma(message: string): string {
  return message.trim().split('\n').pop() ?? '';
}
