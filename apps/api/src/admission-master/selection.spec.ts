import { calculerMoyenne, cleCandidat } from './selection';

describe('Sélection en master', () => {
  it.each([
    [6, 7, 50, 6.5],
    [4.99, 5, 50, 4.99], // 4,995 : jamais arrondi vers le haut
    [5, 5, 33, 5],
    [8, 2, 70, 6.2],
    [8, 2, 0, 2],
    [8, 2, 100, 8],
    [10, 10, 37, 10],
    [0.07, 0.07, 29, 0.07],
  ])('écrit %s, oral %s, écrit à %s %% : %s', (ecrit, oral, poids, attendue) => {
    expect(calculerMoyenne(ecrit, oral, poids)).toBe(attendue);
  });

  it('même personne malgré accents, casse et tirets ; autre date, autre personne', () => {
    const cle = cleCandidat('Diallo-Bah', 'Aïssatou', '1999-04-12');
    expect(cleCandidat(' DIALLO  BAH', 'aissatou', '1999-04-12')).toBe(cle);
    expect(cleCandidat('Diallo-Bah', 'Aïssatou', '1999-04-13')).not.toBe(cle);
  });
});
