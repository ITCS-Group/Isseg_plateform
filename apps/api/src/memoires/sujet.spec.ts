import { normaliserSujet } from './sujet';

describe('normaliserSujet (R-01)', () => {
  it('accents, casse, ponctuation et espaces ne distinguent pas deux sujets', () => {
    const attendu = 'l evaluation des eleves au cœur du college'.replace('œ', 'oe');
    expect(normaliserSujet('L’évaluation des élèves, au cœur du COLLÈGE !')).toBe(attendu);
    expect(normaliserSujet("  l'evaluation  des eleves - au coeur du college ")).toBe(attendu);
  });

  it('les écritures non latines sont conservées, un sujet sans lettre est vide', () => {
    expect(normaliserSujet('ߒߞߏ 2026')).toBe('ߒߞߏ 2026');
    expect(normaliserSujet('--- ?!')).toBe('');
  });
});
