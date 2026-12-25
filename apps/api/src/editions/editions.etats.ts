import { StatutPublication as S, TypePiecePublication as P } from '@prisma/client';

/**
 * Circuit d'une publication (E-01), fonctions pures. Une révision demandée
 * ouvre un nouveau tour de lecture ; une publication parue ne se retire plus.
 */
export type ActionPublication =
  | 'modifier'
  | 'transmettre'
  | 'donnerAvis'
  | 'accepter'
  | 'demanderRevision'
  | 'rejeter'
  | 'attribuerIsbn'
  | 'publier'
  | 'deposerBibliotheque'
  | 'retirer';

/** `vers` absent : l'action ne change pas l'état. */
export const TRANSITIONS_PUBLICATION: Readonly<
  Record<ActionPublication, { depuis: readonly S[]; vers?: S }>
> = {
  modifier: { depuis: [S.DEPOSEE, S.A_REVISER] },
  transmettre: { depuis: [S.DEPOSEE, S.A_REVISER], vers: S.EN_LECTURE },
  donnerAvis: { depuis: [S.EN_LECTURE] },
  accepter: { depuis: [S.EN_LECTURE], vers: S.ACCEPTEE },
  demanderRevision: { depuis: [S.EN_LECTURE], vers: S.A_REVISER },
  rejeter: { depuis: [S.EN_LECTURE], vers: S.REJETEE },
  attribuerIsbn: { depuis: [S.ACCEPTEE] },
  publier: { depuis: [S.ACCEPTEE], vers: S.PUBLIEE },
  deposerBibliotheque: { depuis: [S.PUBLIEE] },
  retirer: { depuis: [S.DEPOSEE, S.EN_LECTURE, S.A_REVISER, S.ACCEPTEE], vers: S.RETIREE },
};

/** États où chaque type de pièce se joint : une pièce ne change plus après l'étape qui l'examine. */
export const ETATS_PIECES: Readonly<Record<P, readonly S[]>> = {
  MANUSCRIT: [S.DEPOSEE, S.A_REVISER],
  RAPPORT_LECTURE: [S.EN_LECTURE],
  VERSION_FINALE: [S.ACCEPTEE],
};
