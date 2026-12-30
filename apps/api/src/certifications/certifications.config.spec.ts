import { listConfigIssues } from '../config/env.validation';
import { lireConfigCertifications, rolesConsultation } from './certifications.config';

describe('Configuration des certifications', () => {
  it('valeurs par défaut, puis surcharge', () => {
    expect(rolesConsultation(lireConfigCertifications({}))).toEqual(['DIRECTEUR_INNOVATION', 'DIRECTEUR_GENERAL']);
    expect(lireConfigCertifications({ CERTIFICATIONS_ROLES_GESTION: ' A, B,A ' }).rolesGestion).toEqual(['A', 'B']);
  });

  it.each([
    ['CERTIFICATIONS_ROLES_GESTION', 'role-secret'],
    ['CERTIFICATIONS_ROLES_LECTURE', ' , '],
  ])('%s=« %s » : anomalie bloquante, sans la valeur', (variable, valeur) => {
    const anomalies = listConfigIssues({ [variable]: valeur });
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('secret');
  });
});
