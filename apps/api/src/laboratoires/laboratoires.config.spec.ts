import { listConfigIssues } from '../config/env.validation';
import { consulteTout, gereTout, lireConfigLaboratoires } from './laboratoires.config';

describe('Configuration des laboratoires', () => {
  it('valeurs par défaut, puis surcharge', () => {
    const config = lireConfigLaboratoires({});
    expect(gereTout(config, { id: 'u', roles: ['DGA_ETUDES'] })).toBe(true);
    expect(gereTout(config, { id: 'u', roles: ['DIRECTEUR_GENERAL'] })).toBe(false);
    expect(consulteTout(config, { id: 'u', roles: ['DIRECTEUR_GENERAL'] })).toBe(true);
    expect(consulteTout(config, { id: 'u', roles: ['ADMIN', 'ENSEIGNANT'] })).toBe(false);
    expect(lireConfigLaboratoires({ LABORATOIRES_ROLES_GESTION: ' A, B,A ' }).rolesGestion).toEqual(['A', 'B']);
  });

  it.each([
    ['LABORATOIRES_ROLES_GESTION', 'role-secret'],
    ['LABORATOIRES_ROLES_LECTURE', ' , '],
  ])('%s=« %s » : anomalie bloquante, sans la valeur', (variable, valeur) => {
    const anomalies = listConfigIssues({ [variable]: valeur });
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('secret');
  });
});
