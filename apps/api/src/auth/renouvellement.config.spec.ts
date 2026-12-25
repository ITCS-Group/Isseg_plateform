import { lireDelaiReprise, listerAnomaliesDelaiReprise } from './renouvellement.config';

describe('JWT_REFRESH_REPRISE_S (P1.3)', () => {
  it.each([
    [undefined, 60],
    ['', 60],
    ['0', 0],
    ['300', 300],
  ])('%s : %i secondes', (valeur, attendu) => {
    const env = { JWT_REFRESH_REPRISE_S: valeur };
    expect(lireDelaiReprise(env)).toBe(attendu);
    expect(listerAnomaliesDelaiReprise(env)).toEqual([]);
  });

  it.each(['301', '-1', '60s', '1.5'])('refuse « %s »', (valeur) => {
    expect(listerAnomaliesDelaiReprise({ JWT_REFRESH_REPRISE_S: valeur })).toHaveLength(1);
  });
});
