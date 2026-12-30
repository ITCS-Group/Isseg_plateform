import { dateExiste, datesDuJour, developper, enHeure, enMinutes, jourIso, versDate } from './horaires';

describe('Horaires', () => {
  it('heures et dates', () => {
    expect(enMinutes('08:30')).toBe(510);
    expect(enHeure(510)).toBe('08:30');
    expect(jourIso('2026-11-02')).toBe(1); // lundi
    expect(jourIso('2026-11-08')).toBe(7); // dimanche
    expect(dateExiste('2028-02-29')).toBe(true);
    for (const faux of ['2027-02-29', '2027-2-1', '2027-01-01T00:00:00Z', '']) expect(dateExiste(faux)).toBe(false);
  });

  it('dates d’un jour de la semaine, bornes comprises, passage d’année compris', () => {
    expect(datesDuJour(1, '2026-11-02', '2026-11-16')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(datesDuJour(5, '2026-12-28', '2027-01-08')).toEqual(['2027-01-01', '2027-01-08']);
    expect(datesDuJour(3, '2026-11-05', '2026-11-10')).toEqual([]);
  });
});

describe('Développement d’un créneau en séances', () => {
  const creneau = {
    jour: 1,
    debut: 480,
    fin: 600,
    local: 'S1',
    semestre: { dateDebut: versDate('2026-11-02'), dateFin: versDate('2026-11-30') },
    exceptions: [
      {
        dateOrigine: versDate('2026-11-09'),
        type: 'ANNULEE' as const,
        motif: 'Férié',
        nouvelleDate: null,
        nouveauDebut: null,
        nouvelleFin: null,
        local: '',
      },
      {
        dateOrigine: versDate('2026-11-16'),
        type: 'DEPLACEE' as const,
        motif: 'Mission',
        nouvelleDate: versDate('2026-11-25'),
        nouveauDebut: 840,
        nouvelleFin: 960,
        local: 'S2',
      },
    ],
  };
  const vue = (du: string, au: string) =>
    developper(creneau, du, au).map((s) => [s.date, s.statut, s.local, s.autre?.date ?? null]);

  it('tout le semestre, sans déborder', () => {
    expect(vue('2026-10-01', '2026-12-31')).toEqual([
      ['2026-11-02', 'PREVUE', 'S1', null],
      ['2026-11-09', 'ANNULEE', 'S1', null],
      ['2026-11-16', 'DEPLACEE', 'S1', '2026-11-25'],
      ['2026-11-23', 'PREVUE', 'S1', null],
      ['2026-11-30', 'PREVUE', 'S1', null],
      ['2026-11-25', 'REPORT', 'S2', '2026-11-16'],
    ]);
  });

  it('une semaine : seulement la moitié du déplacement qui y tombe', () => {
    expect(vue('2026-11-16', '2026-11-22')).toEqual([['2026-11-16', 'DEPLACEE', 'S1', '2026-11-25']]);
    expect(vue('2026-11-24', '2026-11-29')).toEqual([['2026-11-25', 'REPORT', 'S2', '2026-11-16']]);
    expect(vue('2026-12-07', '2026-12-13')).toEqual([]);
  });
});
