import { TypeDocumentOfficiel } from '@prisma/client';
import {
  DEFAUTS_DOCUMENTS_OFFICIELS,
  listerAnomaliesConfigDocumentsOfficiels,
  lireConfigDocumentsOfficiels,
} from './documents-officiels.config';
import { PRODUCTION } from './types-documents';

describe('documents-officiels.config (S-05)', () => {
  it('défauts : Scolarité, tous les types payants, régularité pour certificat et relevé', () => {
    expect(lireConfigDocumentsOfficiels({})).toEqual({
      rolesInstruction: ['SCOLARITE'],
      rolesLecture: ['SCOLARITE'],
      typesPayants: Object.values(TypeDocumentOfficiel),
      typesRegularite: ['CERTIFICAT_SCOLARITE', 'RELEVE_EXTRAIT_ANNUEL'],
      maxEnCoursEtudiant: 10,
      diplomeRolesElaboration: ['SCOLARITE'],
      diplomeRolesSignatureDirection: ['DIRECTEUR_GENERAL'],
      diplomeRolesAnnulation: ['SCOLARITE'],
      diplomeRolesLecture: ['SCOLARITE', 'DIRECTEUR_GENERAL'],
    });
    expect(listerAnomaliesConfigDocumentsOfficiels({})).toEqual([]);
  });

  it('surcharges : listes dédoublonnées, AUCUN pour une liste de types vide, plafond', () => {
    const env = {
      DOCUMENTS_OFFICIELS_ROLES_INSTRUCTION: ' SCOLARITE , SECRETARIAT_CENTRAL,SCOLARITE ',
      DOCUMENTS_OFFICIELS_TYPES_PAYANTS: 'CERTIFICAT_SCOLARITE, ATTESTATION_NIVEAU',
      DOCUMENTS_OFFICIELS_TYPES_REGULARITE: 'AUCUN',
      DOCUMENTS_OFFICIELS_MAX_EN_COURS_ETUDIANT: '3',
      DIPLOME_ROLES_SIGNATURE_DIRECTION: 'DIRECTEUR_GENERAL,DGA_ETUDES',
      DIPLOME_ROLES_ANNULATION: 'DIRECTEUR_GENERAL',
    };
    const config = lireConfigDocumentsOfficiels(env);
    expect(config.rolesInstruction).toEqual(['SCOLARITE', 'SECRETARIAT_CENTRAL']);
    expect(config.typesPayants).toEqual(['CERTIFICAT_SCOLARITE', 'ATTESTATION_NIVEAU']);
    expect(config.typesRegularite).toEqual([]);
    expect(config.maxEnCoursEtudiant).toBe(3);
    expect(config.diplomeRolesSignatureDirection).toEqual(['DIRECTEUR_GENERAL', 'DGA_ETUDES']);
    expect(config.diplomeRolesAnnulation).toEqual(['DIRECTEUR_GENERAL']);
    expect(config.rolesLecture).toEqual([...DEFAUTS_DOCUMENTS_OFFICIELS.rolesLecture]);
    expect(listerAnomaliesConfigDocumentsOfficiels(env)).toEqual([]);
  });

  it('valeurs fautives : anomalies bloquantes sans citer la valeur, défauts à la lecture', () => {
    const env = {
      DOCUMENTS_OFFICIELS_ROLES_LECTURE: ' , ',
      DIPLOME_ROLES_ELABORATION: 'scolarite',
      DOCUMENTS_OFFICIELS_TYPES_PAYANTS: 'CERTIFICAT_SCOLARITE,DIPLOME_SECRET',
      DOCUMENTS_OFFICIELS_TYPES_REGULARITE: 'AUCUN,CERTIFICAT_SCOLARITE',
      DOCUMENTS_OFFICIELS_MAX_EN_COURS_ETUDIANT: '0',
    };
    const anomalies = listerAnomaliesConfigDocumentsOfficiels(env);
    expect(anomalies).toHaveLength(5);
    expect(anomalies.join(' ')).not.toMatch(/DIPLOME_SECRET|scolarite/);
    const config = lireConfigDocumentsOfficiels(env);
    expect(config.rolesLecture).toEqual(['SCOLARITE']);
    expect(config.diplomeRolesElaboration).toEqual(['SCOLARITE']);
    expect(config.typesPayants).toEqual(Object.values(TypeDocumentOfficiel));
    expect(config.maxEnCoursEtudiant).toBe(10);
  });

  it('chaque type a une production : socle B-06 ou relevé N-08', () => {
    for (const type of Object.values(TypeDocumentOfficiel)) {
      expect(PRODUCTION[type]).toBeDefined();
    }
    expect(PRODUCTION.RELEVE_EXTRAIT_ANNUEL).toEqual({ par: 'RELEVES_NOTES' });
    expect(PRODUCTION.CERTIFICAT_SCOLARITE).toEqual({
      par: 'SOCLE',
      registre: 'CERTIFICATS_SCOLARITE',
      modele: 'CERTIFICAT_SCOLARITE_V1',
    });
  });
});
