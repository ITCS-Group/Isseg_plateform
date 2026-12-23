import { createHash } from 'node:crypto';
import {
  type DonneesReleveNotes,
  DonneesModeleInvalidesError,
  MODELE_RELEVE_NOTES_V1,
  trouverModele,
  virgule,
} from './modeles';
import { rendrePdf } from './rendu-pdf';

const ENTETE = {
  numero: 'RN-2026-00001',
  demandeLe: new Date('2026-12-24T10:00:00Z'),
  urlVerification: `https://isseg.example/api/v1/documents/verification/${'A'.repeat(32)}`,
};

const sha = (contenu: Buffer) => createHash('sha256').update(contenu).digest('hex');

/** Forme produite par l'API (construireDonneesReleve, N-08a). */
function donnees(surcharge: Partial<DonneesReleveNotes> = {}): DonneesReleveNotes {
  return {
    etudiant: {
      nom: 'Diallo',
      prenom: 'Mariama',
      matricule: 'ISSEG-2026-0001',
      ine: 'GN123456',
      dateNaissance: '2004-03-09',
    },
    annee: '2026-2027',
    filiere: { code: 'SEDU', nom: "Sciences de l'Éducation" },
    classe: { libelle: 'Licence 1 SEDU', niveau: 'L1' },
    cours: [
      {
        code: 'SEDU101',
        titre: "Introduction aux sciences de l'éducation",
        coefficient: '2.00',
        credits: 4,
        moyenne: '12.50',
        session: 'NORMALE',
        resultat: 'VALIDE',
        creditsAcquis: 4,
      },
      {
        code: 'SEDU102',
        titre: 'Psychologie du développement',
        coefficient: '1.50',
        credits: 3,
        moyenne: '9.25',
        session: 'RATTRAPAGE',
        resultat: 'NON_VALIDE',
        creditsAcquis: 0,
      },
    ],
    moyenneGenerale: '11.11',
    mention: 'Passable',
    creditsValides: 4,
    creditsInscrits: 7,
    remplace: null,
    empreinteResultats: 'a'.repeat(64),
    ...surcharge,
  };
}

const valider = (d: unknown) => MODELE_RELEVE_NOTES_V1.valider(d as Record<string, unknown>);

function problemes(d: unknown): string[] {
  try {
    valider(d);
  } catch (erreur) {
    expect(erreur).toBeInstanceOf(DonneesModeleInvalidesError);
    expect((erreur as Error).message).not.toContain('Diallo');
    return (erreur as DonneesModeleInvalidesError).problemes;
  }
  throw new Error('données acceptées');
}

describe('RELEVE_NOTES_V1 : validation', () => {
  it('connu du registre', () => {
    expect(trouverModele('RELEVE_NOTES_V1')).toBe(MODELE_RELEVE_NOTES_V1);
  });

  it('accepte la forme produite par l’API, valeurs nulles comprises', () => {
    expect(valider(donnees())).toEqual(donnees());
    const sansResultat = donnees({
      moyenneGenerale: null,
      mention: null,
      remplace: 'RN-2026-00000',
      etudiant: { ...donnees().etudiant, ine: null },
    });
    expect(valider(sansResultat)).toEqual(sansResultat);
  });

  it('liste blanche à chaque niveau, sans citer les valeurs', () => {
    const d = donnees() as unknown as Record<string, unknown>;
    const liste = problemes({
      ...d,
      intrus: 'Diallo',
      etudiant: { ...donnees().etudiant, adresse: 'Diallo' },
      cours: [{ ...donnees().cours[0], note: 'Diallo' }],
    });
    expect(liste).toEqual([
      'champs inconnus : 1',
      'etudiant : champs inconnus : 1',
      'cours[0].champs inconnus : 1',
    ]);
  });

  it('formats : nombres, dates, énumérations, empreinte', () => {
    const liste = problemes(
      donnees({
        etudiant: { ...donnees().etudiant, nom: '', dateNaissance: '09/03/2004' },
        cours: [
          {
            ...donnees().cours[0],
            moyenne: '12,5',
            coefficient: 'deux',
            credits: -1,
            session: 'SPECIALE' as never,
            resultat: 'ADMIS' as never,
          },
        ],
        moyenneGenerale: '11.1.1',
        creditsValides: 1.5,
        empreinteResultats: 'xyz',
      }),
    );
    expect(liste).toEqual([
      'cours[0].coefficient : nombre décimal attendu',
      'cours[0].credits : entier positif attendu',
      'cours[0].moyenne : nombre décimal attendu',
      'cours[0].session : valeur hors liste',
      'cours[0].resultat : valeur hors liste',
      'etudiant.nom : texte non vide attendu',
      'etudiant.dateNaissance : date AAAA-MM-JJ attendu',
      'moyenneGenerale : nombre décimal attendu',
      'creditsValides : entier positif attendu',
      'empreinteResultats : empreinte SHA-256 attendu',
    ]);
  });

  it('refuse un relevé sans cours, des sous-objets absents', () => {
    expect(problemes(donnees({ cours: [] }))).toEqual(['cours : liste de 1 à 100 cours attendue']);
    const { etudiant: _e, ...sansEtudiant } = donnees();
    expect(problemes(sansEtudiant)).toContain('etudiant : objet attendu');
  });
});

describe('RELEVE_NOTES_V1 : rendu', () => {
  it('produit un PDF déterministe', async () => {
    const a = await rendrePdf(MODELE_RELEVE_NOTES_V1, valider(donnees()), ENTETE);
    const b = await rendrePdf(MODELE_RELEVE_NOTES_V1, valider(donnees()), ENTETE);
    expect(a.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(sha(a)).toBe(sha(b));
  });

  it('la mention du relevé remplacé change le document', async () => {
    const original = await rendrePdf(MODELE_RELEVE_NOTES_V1, donnees(), ENTETE);
    const rectificatif = await rendrePdf(
      MODELE_RELEVE_NOTES_V1,
      donnees({ remplace: 'RN-2026-00000' }),
      ENTETE,
    );
    expect(sha(rectificatif)).not.toBe(sha(original));
  });

  it('un long relevé tient sur plusieurs pages', async () => {
    const cours = Array.from({ length: 60 }, (_, i) => ({
      ...donnees().cours[0],
      code: `C${i}`,
      titre: 'Intitulé de cours suffisamment long pour tenir sur deux lignes du tableau',
    }));
    const pdf = await rendrePdf(MODELE_RELEVE_NOTES_V1, valider(donnees({ cours })), ENTETE);
    const pages = pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? [];
    expect(pages.length).toBeGreaterThanOrEqual(3);
  });
});

describe('virgule', () => {
  it('affiche le séparateur décimal à la française', () => {
    expect(virgule('12.50')).toBe('12,50');
    expect(virgule('4')).toBe('4');
  });
});
