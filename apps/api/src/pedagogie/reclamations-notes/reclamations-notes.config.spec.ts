import {
  DUREE_RECLAMATION_DEFAUT_JOURS,
  echeanceReclamation,
  lireConfigReclamationsNotes,
  listerAnomaliesConfigReclamationsNotes,
} from './reclamations-notes.config';

describe('Configuration de la période de réclamation (N-05)', () => {
  it('sans variable : 15 jours (hypothèse de première version)', () => {
    expect(DUREE_RECLAMATION_DEFAUT_JOURS).toBe(15);
    expect(lireConfigReclamationsNotes({})).toEqual({ dureeJours: 15 });
    expect(listerAnomaliesConfigReclamationsNotes({})).toEqual([]);
  });

  it('variable vide : valeur par défaut, sans anomalie', () => {
    expect(lireConfigReclamationsNotes({ NOTES_RECLAMATION_DUREE_JOURS: '  ' })).toEqual({ dureeJours: 15 });
    expect(listerAnomaliesConfigReclamationsNotes({ NOTES_RECLAMATION_DUREE_JOURS: '' })).toEqual([]);
  });

  it.each(['1', '30', '90', ' 8 '])('durée valide « %s »', (valeur) => {
    expect(listerAnomaliesConfigReclamationsNotes({ NOTES_RECLAMATION_DUREE_JOURS: valeur })).toEqual([]);
    expect(lireConfigReclamationsNotes({ NOTES_RECLAMATION_DUREE_JOURS: valeur }).dureeJours).toBe(
      Number(valeur.trim()),
    );
  });

  it.each(['00', '91', '-3', '7.5', 'quinze'])('durée invalide « %s » : une anomalie, sans la valeur', (valeur) => {
    const anomalies = listerAnomaliesConfigReclamationsNotes({ NOTES_RECLAMATION_DUREE_JOURS: valeur });
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0]).toContain('NOTES_RECLAMATION_DUREE_JOURS');
    expect(anomalies[0]).not.toContain(valeur);
  });

  it('échéance : publication + durée en jours calendaires', () => {
    const publieLe = new Date('2026-12-24T10:00:00.000Z');
    expect(echeanceReclamation(publieLe, { dureeJours: 15 })).toEqual(new Date('2027-01-08T10:00:00.000Z'));
  });
});
