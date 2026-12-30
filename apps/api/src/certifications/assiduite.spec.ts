import { calculerAssiduite, cleParticipant, obstacleReussite } from './assiduite';

const releve = (presents: number, absents: number) => [
  ...Array.from({ length: presents }, () => ({ present: true })),
  ...Array.from({ length: absents }, () => ({ present: false })),
];

describe('Assiduité', () => {
  it('taux sur toutes les journées, arrondi vers le bas', () => {
    expect(calculerAssiduite(3, releve(2, 1))).toEqual({ journees: 3, relevees: 3, presents: 2, taux: 66 });
    expect(calculerAssiduite(4, releve(2, 0))).toEqual({ journees: 4, relevees: 2, presents: 2, taux: 50 });
    expect(calculerAssiduite(0, [])).toEqual({ journees: 0, relevees: 0, presents: 0, taux: null });
  });

  it.each([
    [3, releve(0, 0), null, null],
    [0, [], 80, /Aucune journée/],
    [10, releve(9, 0), 80, /relever pour 1 journée/],
    [3, releve(2, 1), 67, /66 %, minimum 67 %/],
    [10, releve(8, 2), 80, null],
  ])('%s journée(s), minimum %# : obstacle attendu', (journees, presences, minimum, attendu) => {
    const obstacle = obstacleReussite(calculerAssiduite(journees, presences), minimum);
    if (attendu === null) expect(obstacle).toBeNull();
    else expect(obstacle).toMatch(attendu);
  });

  it('même personne malgré accents, casse et tirets', () => {
    expect(cleParticipant('DIALLO  BAH', 'aissatou', '1990-05-14')).toBe(
      cleParticipant('Diallo-Bah', 'Aïssatou', '1990-05-14'),
    );
  });
});
