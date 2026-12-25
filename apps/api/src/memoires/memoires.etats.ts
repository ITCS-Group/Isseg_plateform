import { StatutMemoire as S } from '@prisma/client';

/** Circuit d'un mémoire (R-01) : états de départ de chaque action. */
export type EtapeMemoire =
  | 'modifier'
  | 'deciderSujet'
  | 'changerEncadrement'
  | 'deposer'
  | 'donnerAvis'
  | 'programmer'
  | 'saisirResultat'
  | 'abandonner';

export const ETATS_DEPART: Readonly<Record<EtapeMemoire, readonly S[]>> = {
  modifier: [S.PROPOSE, S.VALIDE],
  deciderSujet: [S.PROPOSE],
  // Après l'autorisation, l'encadrant qui l'a donnée reste celui du mémoire.
  changerEncadrement: [S.VALIDE, S.DEPOSE],
  // Un manuscrit se remplace tant que l'encadrant ne s'est pas prononcé.
  deposer: [S.VALIDE, S.DEPOSE],
  donnerAvis: [S.DEPOSE],
  programmer: [S.AUTORISE, S.PROGRAMME],
  saisirResultat: [S.PROGRAMME],
  abandonner: [S.PROPOSE, S.VALIDE, S.DEPOSE, S.AUTORISE, S.PROGRAMME],
};
