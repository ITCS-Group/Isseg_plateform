import { StatutDemandeTravaux as S } from '@prisma/client';
import { type ActionTravaux, TRANSITIONS_TRAVAUX, transitionPermise } from './travaux.etats';

describe('Machine d’états des demandes de travaux (MB-01)', () => {
  it('circuit nominal : signalement → constat → devis → validation → exécution → rapport → clôture', () => {
    const chemin: Array<[ActionTravaux, S]> = [
      ['constater', S.SIGNALEE],
      ['soumettreDevis', S.CONSTATEE],
      ['validerDevis', S.DEVIS_A_VALIDER],
      ['demarrer', S.DEVIS_VALIDE],
      ['terminer', S.EN_EXECUTION],
      ['cloturer', S.TERMINEE],
    ];
    let etat: S = S.SIGNALEE;
    for (const [action, attendu] of chemin) {
      expect(etat).toBe(attendu);
      expect(transitionPermise(action, etat)).toBe(true);
      etat = TRANSITIONS_TRAVAUX[action].vers;
    }
    expect(etat).toBe(S.CLOTUREE);
  });

  it('un devis refusé renvoie au constat', () => {
    expect(TRANSITIONS_TRAVAUX.refuserDevis).toEqual({ depuis: [S.DEVIS_A_VALIDER], vers: S.CONSTATEE });
  });

  it('aucun saut d’étape ni retour depuis un état final', () => {
    expect(transitionPermise('demarrer', S.CONSTATEE)).toBe(false);
    expect(transitionPermise('cloturer', S.EN_EXECUTION)).toBe(false);
    for (const action of Object.keys(TRANSITIONS_TRAVAUX) as ActionTravaux[]) {
      expect(transitionPermise(action, S.CLOTUREE)).toBe(false);
      expect(transitionPermise(action, S.ANNULEE)).toBe(false);
    }
  });

  it('annulation possible jusqu’au devis validé, plus après le début de l’exécution', () => {
    expect(
      [S.SIGNALEE, S.CONSTATEE, S.DEVIS_A_VALIDER, S.DEVIS_VALIDE].every((e) =>
        transitionPermise('annuler', e),
      ),
    ).toBe(true);
    expect(transitionPermise('annuler', S.EN_EXECUTION)).toBe(false);
    expect(transitionPermise('annuler', S.TERMINEE)).toBe(false);
  });
});
