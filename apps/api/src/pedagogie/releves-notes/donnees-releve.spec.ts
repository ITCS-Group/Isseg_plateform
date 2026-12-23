import { Prisma } from '@prisma/client';
import type { ResultatAnnuelCalcule, ResultatCours } from '../resultats-annuels/calcul-resultats';
import { construireDonneesReleve, type InscriptionReleve } from './donnees-releve';

const D = (v: string) => new Prisma.Decimal(v);

const INSCRIPTION: InscriptionReleve = {
  etudiant: {
    matriculeUnique: 'ISSEG-2026-0001',
    ine: null,
    dateNaissance: new Date('2001-03-04T00:00:00Z'),
    utilisateur: { nom: 'Diallo', prenom: 'Awa' },
  },
  anneeUniversitaire: { libelle: '2026-2027' },
  classe: { libelle: 'L1 A', niveau: 'L1', filiere: { code: 'SEDU', nom: 'Sciences de l’éducation' } },
};

function cours(overrides: Partial<ResultatCours> = {}): ResultatCours {
  return {
    coursClasseId: 'cc-1',
    codeCours: 'SEDU-101',
    titre: 'Psychologie',
    coefficient: D('2'),
    credits: 6,
    statut: 'VALIDE',
    moyenneSessionNormale: D('14.5'),
    noteRattrapage: null,
    rattrapageApplique: false,
    moyenne: D('14.5'),
    creditsAcquis: 6,
    raison: null,
    ...overrides,
  };
}

function resultat(overrides: Partial<ResultatAnnuelCalcule> = {}): ResultatAnnuelCalcule {
  return {
    cours: [
      cours(),
      cours({
        coursClasseId: 'cc-2',
        codeCours: 'SEDU-102',
        titre: 'Didactique',
        coefficient: D('1'),
        credits: 4,
        statut: 'VALIDE',
        moyenneSessionNormale: D('7'),
        noteRattrapage: D('11'),
        rattrapageApplique: true,
        moyenne: D('11'),
        creditsAcquis: 4,
      }),
    ],
    complet: true,
    moyenneGenerale: D('13.333'),
    mention: 'Passable',
    creditsValides: 10,
    creditsInscrits: 10,
    dettes: [],
    ...overrides,
  };
}

describe('construireDonneesReleve (N-08, contrat du modèle RELEVE_NOTES_V1)', () => {
  it('prépare toutes les valeurs affichées : décimales fixes, session retenue, dates AAAA-MM-JJ', () => {
    const donnees = construireDonneesReleve(INSCRIPTION, resultat(), 2, null);

    expect(donnees).toEqual({
      etudiant: {
        nom: 'Diallo',
        prenom: 'Awa',
        matricule: 'ISSEG-2026-0001',
        ine: null,
        dateNaissance: '2001-03-04',
      },
      annee: '2026-2027',
      filiere: { code: 'SEDU', nom: 'Sciences de l’éducation' },
      classe: { libelle: 'L1 A', niveau: 'L1' },
      cours: [
        {
          code: 'SEDU-101',
          titre: 'Psychologie',
          coefficient: '2.00',
          credits: 6,
          moyenne: '14.50',
          session: 'NORMALE',
          resultat: 'VALIDE',
          creditsAcquis: 6,
        },
        {
          code: 'SEDU-102',
          titre: 'Didactique',
          coefficient: '1.00',
          credits: 4,
          moyenne: '11.00',
          session: 'RATTRAPAGE',
          resultat: 'VALIDE',
          creditsAcquis: 4,
        },
      ],
      moyenneGenerale: '13.33',
      mention: 'Passable',
      creditsValides: 10,
      creditsInscrits: 10,
      remplace: null,
      empreinteResultats: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });

  it('un cours non validé figure avec son résultat ; aucune décimale si le paramètre vaut 0', () => {
    const donnees = construireDonneesReleve(
      INSCRIPTION,
      resultat({ cours: [cours({ statut: 'NON_VALIDE', moyenne: D('8.4'), creditsAcquis: 0 })] }),
      0,
      null,
    );
    expect(donnees.cours[0]).toMatchObject({ moyenne: '8', resultat: 'NON_VALIDE', creditsAcquis: 0 });
    expect(donnees.moyenneGenerale).toBe('13');
  });

  it('empreinte : identique pour des résultats identiques, indépendante de « remplace »', () => {
    const a = construireDonneesReleve(INSCRIPTION, resultat(), 2, null);
    const b = construireDonneesReleve(INSCRIPTION, resultat(), 2, 'RN-2027-00001');
    const c = construireDonneesReleve(INSCRIPTION, resultat({ mention: 'Bien' }), 2, null);
    expect(b.empreinteResultats).toBe(a.empreinteResultats);
    expect(b.remplace).toBe('RN-2027-00001');
    expect(c.empreinteResultats).not.toBe(a.empreinteResultats);
  });

  it('refuse un résultat incomplet, un cours non calculé ou un étudiant sans matricule', () => {
    expect(() => construireDonneesReleve(INSCRIPTION, resultat({ complet: false }), 2, null)).toThrow(
      /incomplet/,
    );
    expect(() =>
      construireDonneesReleve(INSCRIPTION, resultat({ cours: [cours({ moyenne: null })] }), 2, null),
    ).toThrow(/non calculé/);
    const sansMatricule = { ...INSCRIPTION, etudiant: { ...INSCRIPTION.etudiant, matriculeUnique: null } };
    expect(() => construireDonneesReleve(sansMatricule, resultat(), 2, null)).toThrow(/matricule/);
  });
});
