import {
  evenementCategorie,
  evenementCours,
  evenementDesinscription,
  evenementInscription,
  evenementUtilisateur,
  MOODLE_CATEGORIE_SYNC,
  MOODLE_COURS_SYNC,
  MOODLE_DESINSCRIPTION_SYNC,
  MOODLE_INSCRIPTION_SYNC,
  MOODLE_UTILISATEUR_SYNC,
  shortnameCoursClasse,
} from './moodle-sync.events';

/**
 * Le microservice valide en liste blanche (forbidNonWhitelisted) : un champ
 * en trop vaut un 400 définitif. Les clés de chaque payload doivent donc être
 * EXACTEMENT celles du corps de la route (services/moodle-service, sync.dto.ts).
 */
const CLES_CONTRAT = {
  [MOODLE_UTILISATEUR_SYNC]: ['email', 'idnumber', 'nom', 'prenom'],
  [MOODLE_CATEGORIE_SYNC]: ['idnumber', 'nom'],
  [MOODLE_COURS_SYNC]: ['categorieIdnumber', 'fullname', 'idnumber', 'resume', 'shortname'],
  [MOODLE_INSCRIPTION_SYNC]: ['coursIdnumber', 'role', 'utilisateurIdnumber'],
  [MOODLE_DESINSCRIPTION_SYNC]: ['coursIdnumber', 'utilisateurIdnumber'],
};

const UTILISATEUR_ID = '11111111-1111-4111-8111-111111111111';
const FILIERE_ID = '22222222-2222-4222-8222-222222222222';
const COURS_CLASSE_ID = '33333333-3333-4333-8333-333333333333';

const COURS_CLASSE = {
  id: COURS_CLASSE_ID,
  cours: {
    codeCours: 'SEDU-L3-S1-101',
    titre: "Psychologie de l'éducation",
    description: '  Fondements de la psychologie appliquée.  ',
  },
  classe: { codeClasse: 'SEDU-L3-A', libelle: 'Licence 3 Section A', filiereId: FILIERE_ID },
};

describe('événements Moodle — conformité au contrat du microservice', () => {
  it('utilisateur : { idnumber, email, prenom, nom }, aggregateId = compte', () => {
    const evenement = evenementUtilisateur({
      id: UTILISATEUR_ID,
      email: 'awa.bah@isseg.edu.gn',
      nom: 'BAH',
      prenom: 'Awa',
    });
    expect(evenement).toEqual({
      eventType: MOODLE_UTILISATEUR_SYNC,
      aggregateId: UTILISATEUR_ID,
      payload: { idnumber: UTILISATEUR_ID, email: 'awa.bah@isseg.edu.gn', prenom: 'Awa', nom: 'BAH' },
    });
    expect(Object.keys(evenement.payload).sort()).toEqual(CLES_CONTRAT[MOODLE_UTILISATEUR_SYNC]);
  });

  it('utilisateur : noms tronqués à 100 caractères, e-mail jamais modifié', () => {
    const long = 'N'.repeat(150);
    const { payload } = evenementUtilisateur({
      id: UTILISATEUR_ID,
      email: 'X@ISSEG.EDU.GN',
      nom: long,
      prenom: long,
    });
    expect(payload).toMatchObject({ nom: 'N'.repeat(100), prenom: 'N'.repeat(100), email: 'X@ISSEG.EDU.GN' });
  });

  it('catégorie : { idnumber: filiereId, nom }', () => {
    const evenement = evenementCategorie({ id: FILIERE_ID, nom: "Sciences de l'éducation" });
    expect(evenement).toEqual({
      eventType: MOODLE_CATEGORIE_SYNC,
      aggregateId: FILIERE_ID,
      payload: { idnumber: FILIERE_ID, nom: "Sciences de l'éducation" },
    });
    expect(Object.keys(evenement.payload).sort()).toEqual(CLES_CONTRAT[MOODLE_CATEGORIE_SYNC]);
  });

  it('cours : idnumber = cours-classe, shortname code cours/code classe, catégorie = filière', () => {
    const evenement = evenementCours(COURS_CLASSE);
    expect(evenement).toEqual({
      eventType: MOODLE_COURS_SYNC,
      aggregateId: COURS_CLASSE_ID,
      payload: {
        idnumber: COURS_CLASSE_ID,
        shortname: 'SEDU-L3-S1-101/SEDU-L3-A',
        fullname: "Psychologie de l'éducation — Licence 3 Section A",
        categorieIdnumber: FILIERE_ID,
        resume: 'Fondements de la psychologie appliquée.',
      },
    });
    expect(Object.keys(evenement.payload).sort()).toEqual(CLES_CONTRAT[MOODLE_COURS_SYNC]);
  });

  it('cours : résumé vide omis (champ facultatif), fullname tronqué à 254', () => {
    const { payload } = evenementCours({
      ...COURS_CLASSE,
      cours: { ...COURS_CLASSE.cours, titre: 'T'.repeat(300), description: '   ' },
    });
    expect(payload).not.toHaveProperty('resume');
    expect((payload as { fullname: string }).fullname).toHaveLength(254);
  });

  it('shortname : unique par couple (cours, classe), séparateur absent des codes de classe', () => {
    expect(shortnameCoursClasse('INF-101', 'L1-A')).toBe('INF-101/L1-A');
    expect(shortnameCoursClasse('INF-101', 'L1-A')).not.toBe(shortnameCoursClasse('INF', '101-L1-A'));
  });

  it.each(['ETUDIANT', 'ENSEIGNANT'] as const)('inscription : rôle %s', (role) => {
    const evenement = evenementInscription(COURS_CLASSE_ID, UTILISATEUR_ID, role);
    expect(evenement).toEqual({
      eventType: MOODLE_INSCRIPTION_SYNC,
      aggregateId: COURS_CLASSE_ID,
      payload: { coursIdnumber: COURS_CLASSE_ID, utilisateurIdnumber: UTILISATEUR_ID, role },
    });
    expect(Object.keys(evenement.payload).sort()).toEqual(CLES_CONTRAT[MOODLE_INSCRIPTION_SYNC]);
  });

  it('désinscription : { coursIdnumber, utilisateurIdnumber }', () => {
    const evenement = evenementDesinscription(COURS_CLASSE_ID, UTILISATEUR_ID);
    expect(evenement).toEqual({
      eventType: MOODLE_DESINSCRIPTION_SYNC,
      aggregateId: COURS_CLASSE_ID,
      payload: { coursIdnumber: COURS_CLASSE_ID, utilisateurIdnumber: UTILISATEUR_ID },
    });
    expect(Object.keys(evenement.payload).sort()).toEqual(CLES_CONTRAT[MOODLE_DESINSCRIPTION_SYNC]);
  });
});
