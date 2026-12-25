import { champsDivergents, comparer, normaliser, valeursDelivrees, type ValeursDiplome } from './comparaison';

const DELIVRE: ValeursDiplome = {
  numero: 'DIP-2026-00001',
  nom: 'Camara',
  prenom: 'Saïdou',
  dateNaissance: '2003-01-02',
  intitule: 'Licence professionnelle en Sciences de l’Éducation',
  mention: 'Bien',
  anneeUniversitaire: '2025-2026',
};

describe('comparaison (S-08)', () => {
  it('normalise accents, casse, ponctuation et espaces', () => {
    expect(normaliser('  Sciences  de l’Éducation ')).toBe('SCIENCES DE L EDUCATION');
    expect(normaliser("Sciences de l'education")).toBe(normaliser('Sciences de l’Éducation'));
  });

  it('concorde malgré la présentation ; une lettre ou une date changée diffère', () => {
    const ecarts = comparer(
      { ...DELIVRE, nom: 'CAMARA', prenom: 'saidou', mention: 'Très bien', dateNaissance: '2003-02-01' },
      DELIVRE,
    );
    expect(ecarts.find((e) => e.champ === 'nom')?.concorde).toBe(true);
    expect(ecarts.find((e) => e.champ === 'prenom')?.concorde).toBe(true);
    expect(champsDivergents(ecarts)).toEqual(['dateNaissance', 'mention']);
  });

  it('valeur non relevée : rien à comparer ; valeur relevée mais jamais délivrée : écart', () => {
    const nonLue = comparer({ ...DELIVRE, mention: null }, DELIVRE);
    expect(nonLue.find((e) => e.champ === 'mention')?.concorde).toBeNull();
    expect(champsDivergents(nonLue)).toEqual([]);
    expect(champsDivergents(comparer(DELIVRE, { ...DELIVRE, mention: null }))).toEqual(['mention']);
  });

  it('lit les données figées du diplôme, sans échouer sur un contenu inattendu', () => {
    const donnees = {
      intitule: DELIVRE.intitule,
      mention: null,
      etudiant: { nom: 'Camara', prenom: 'Saïdou', dateNaissance: '2003-01-02' },
      anneeUniversitaire: '2025-2026',
    };
    expect(valeursDelivrees('DIP-2026-00001', donnees)).toEqual({ ...DELIVRE, mention: null });
    expect(valeursDelivrees(null, 'x')).toMatchObject({ numero: null, nom: null, intitule: null });
  });
});
