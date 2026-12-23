import {
  ETAPES_DECISIONNELLES,
  ROLES_PAR_ETAPE_DEFAUT,
  lireConfigCircuitNotes,
  listerAnomaliesConfigCircuitNotes,
  variableRolesEtape,
} from './circuit-notes.config';

describe('circuit-notes.config (N-03)', () => {
  it('sans variable : rôles par défaut du plan pour chaque étape décisionnelle', () => {
    expect(lireConfigCircuitNotes({}).rolesParEtape).toEqual({
      SAISIE_ENSEIGNANT: ['ENSEIGNANT'],
      SECTION: ['CHEF_SECTION'],
      COMITE_PROGRAMME: ['CHEF_SECTION'],
      CONSEIL_DEPARTEMENT: ['CHEF_DEPARTEMENT'],
      COMMISSION_PEDAGOGIQUE: ['DGA_ETUDES'],
      GRAND_CONSEIL: ['DIRECTEUR_GENERAL'],
    });
    expect(listerAnomaliesConfigCircuitNotes({})).toEqual([]);
  });

  it('l’état final PUBLIE n’a pas de décideur', () => {
    expect(ETAPES_DECISIONNELLES).not.toContain('PUBLIE');
  });

  it('surcharge : liste découpée, espaces retirés, doublons supprimés', () => {
    const env = { CIRCUIT_NOTES_ROLES_COMITE_PROGRAMME: ' CHEF_SECTION , SECRETAIRE_DEPARTEMENT,CHEF_SECTION ' };
    expect(lireConfigCircuitNotes(env).rolesParEtape.COMITE_PROGRAMME).toEqual([
      'CHEF_SECTION',
      'SECRETAIRE_DEPARTEMENT',
    ]);
    expect(listerAnomaliesConfigCircuitNotes(env)).toEqual([]);
  });

  it('la configuration renvoyée est une copie : modifier l’une ne touche pas les défauts', () => {
    lireConfigCircuitNotes({}).rolesParEtape.SECTION.push('ADMIN');
    expect(ROLES_PAR_ETAPE_DEFAUT.SECTION).toEqual(['CHEF_SECTION']);
  });

  it('variable présente mais vide : anomalie (jamais de repli silencieux)', () => {
    const anomalies = listerAnomaliesConfigCircuitNotes({ CIRCUIT_NOTES_ROLES_SECTION: ' , ' });
    expect(anomalies).toEqual([expect.stringContaining('CIRCUIT_NOTES_ROLES_SECTION')]);
  });

  it('nom de rôle mal formé : anomalie, sans recopier la valeur', () => {
    const anomalies = listerAnomaliesConfigCircuitNotes({
      [variableRolesEtape('GRAND_CONSEIL')]: 'directeur général',
    });
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0]).toContain('CIRCUIT_NOTES_ROLES_GRAND_CONSEIL');
    expect(anomalies[0]).not.toContain('directeur');
  });
});
