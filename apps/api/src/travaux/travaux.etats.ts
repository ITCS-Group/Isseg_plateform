import { StatutDemandeTravaux as S } from '@prisma/client';

/**
 * Machine d'états des demandes de travaux (MB-01), d'après le circuit décrit
 * par le service technique (entretien Groupe 6). Fonctions pures.
 *
 * Hypothèses V1 : un devis refusé renvoie la demande au constat (un nouveau
 * devis est attendu) ; une demande ne s'annule plus une fois l'exécution
 * commencée (les travaux engagés vont jusqu'au rapport).
 */
export type ActionTravaux =
  | 'constater'
  | 'soumettreDevis'
  | 'validerDevis'
  | 'refuserDevis'
  | 'demarrer'
  | 'terminer'
  | 'cloturer'
  | 'annuler';

export const TRANSITIONS_TRAVAUX: Readonly<Record<ActionTravaux, { depuis: readonly S[]; vers: S }>> = {
  constater: { depuis: [S.SIGNALEE], vers: S.CONSTATEE },
  soumettreDevis: { depuis: [S.CONSTATEE], vers: S.DEVIS_A_VALIDER },
  validerDevis: { depuis: [S.DEVIS_A_VALIDER], vers: S.DEVIS_VALIDE },
  refuserDevis: { depuis: [S.DEVIS_A_VALIDER], vers: S.CONSTATEE },
  demarrer: { depuis: [S.DEVIS_VALIDE], vers: S.EN_EXECUTION },
  terminer: { depuis: [S.EN_EXECUTION], vers: S.TERMINEE },
  cloturer: { depuis: [S.TERMINEE], vers: S.CLOTUREE },
  annuler: { depuis: [S.SIGNALEE, S.CONSTATEE, S.DEVIS_A_VALIDER, S.DEVIS_VALIDE], vers: S.ANNULEE },
};

/** États où la demande n'évolue plus : aucune pièce ne s'y ajoute. */
export const ETATS_FINAUX: readonly S[] = [S.CLOTUREE, S.ANNULEE];

export function transitionPermise(action: ActionTravaux, statut: S): boolean {
  return TRANSITIONS_TRAVAUX[action].depuis.includes(statut);
}
