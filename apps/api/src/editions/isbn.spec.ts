import { normaliserIsbn } from './isbn';

describe('normaliserIsbn (E-01)', () => {
  it.each([
    ['978-2-1234-5680-3', '9782123456803'],
    ['978 2 1234 5681 0', '9782123456810'],
    ['9791234567896', '9791234567896'],
  ])('%s est accepté sans séparateur', (saisi, attendu) => {
    expect(normaliserIsbn(saisi)).toBe(attendu);
  });

  it.each([
    ['clé de contrôle fausse', '978-2-1234-5680-4'],
    ['chiffres intervertis', '9782123465803'],
    ['ISBN-10', '2-1234-5680-2'],
    ['préfixe inconnu', '9772123456806'],
    ['lettres', '97821234568O3'],
    ['vide', ''],
  ])('refus : %s', (_cas, saisi) => {
    expect(normaliserIsbn(saisi)).toBeNull();
  });
});
