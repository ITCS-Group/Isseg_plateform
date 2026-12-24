import { DEFAUTS_CONGES, listerAnomaliesConfigConges, lireConfigConges } from './conges.config';

describe('conges.config (S-06)', () => {
  it('défauts : Scolarité en saisie, quatre motifs, un an au plus, pièce obligatoire', () => {
    expect(lireConfigConges({})).toEqual({
      rolesSaisie: ['SCOLARITE'],
      rolesLecture: ['ADMIN', 'SCOLARITE', 'DGA_ETUDES', 'DIRECTEUR_GENERAL'],
      motifs: ['MALADIE', 'VOYAGE', 'DOUBLE_INSCRIPTION', 'ACCIDENT'],
      dureeMaxJours: 365,
      pieceObligatoire: true,
    });
    expect(listerAnomaliesConfigConges({})).toEqual([]);
  });

  it('surcharges : listes dédoublonnées, durée, pièce débrayable', () => {
    const config = lireConfigConges({
      CONGE_ROLES_SAISIE: ' SCOLARITE , SECRETARIAT_CENTRAL,SCOLARITE ',
      CONGE_MOTIFS: 'MALADIE,MATERNITE',
      CONGE_DUREE_MAX_JOURS: '180',
      CONGE_PIECE_OBLIGATOIRE: 'false',
    });
    expect(config.rolesSaisie).toEqual(['SCOLARITE', 'SECRETARIAT_CENTRAL']);
    expect(config.motifs).toEqual(['MALADIE', 'MATERNITE']);
    expect(config.dureeMaxJours).toBe(180);
    expect(config.pieceObligatoire).toBe(false);
    expect(config.rolesLecture).toEqual([...DEFAUTS_CONGES.rolesLecture]);
  });

  it('valeurs fautives : anomalies bloquantes sans citer la valeur', () => {
    const anomalies = listerAnomaliesConfigConges({
      CONGE_ROLES_LECTURE: ' , ',
      CONGE_MOTIFS: 'maladie',
      CONGE_DUREE_MAX_JOURS: '1000',
      CONGE_PIECE_OBLIGATOIRE: 'peut-être',
    });
    expect(anomalies).toEqual([
      'CONGE_ROLES_LECTURE : au moins une valeur attendue (liste séparée par des virgules)',
      'CONGE_MOTIFS : code invalide (majuscules, chiffres et « _ » uniquement)',
      'CONGE_DUREE_MAX_JOURS : entier attendu entre 1 et 730',
      'CONGE_PIECE_OBLIGATOIRE : valeur attendue true ou false',
    ]);
    expect(anomalies.join()).not.toMatch(/maladie|1000|peut-être/);
  });

  it('durée hors bornes ignorée par la lecture (défaut conservé)', () => {
    expect(lireConfigConges({ CONGE_DUREE_MAX_JOURS: '0' }).dureeMaxJours).toBe(365);
    expect(lireConfigConges({ CONGE_DUREE_MAX_JOURS: 'abc' }).dureeMaxJours).toBe(365);
  });
});
