import { createHash } from 'node:crypto';
import {
  type DonneesDiplome,
  type DonneesDocumentScolarite,
  DonneesModeleInvalidesError,
  MODELE_ATTESTATION_V1,
  MODELE_CERTIFICAT_SCOLARITE_V1,
  MODELE_DIPLOME_V1,
  type ModeleDocument,
  trouverModele,
} from './modeles';
import { rendrePdf } from './rendu-pdf';

const ENTETE = {
  numero: 'DOC-2026-00001',
  demandeLe: new Date('2026-12-24T10:00:00Z'),
  urlVerification: `https://isseg.example/api/v1/documents/verification/${'A'.repeat(32)}`,
};

const sha = (contenu: Buffer) => createHash('sha256').update(contenu).digest('hex');
const nombreDePages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

const ETUDIANT = {
  nom: 'Diallo',
  prenom: 'Mariama',
  dateNaissance: '2004-03-09',
  matricule: 'ISSEG-2026-0001',
  ine: 'GN123456',
};

/** Forme produite par l'API (`donneesDocument`, S-05). */
function attestation(surcharge: Partial<DonneesDocumentScolarite> = {}): DonneesDocumentScolarite {
  return {
    type: 'ATTESTATION_NIVEAU',
    libelle: 'Attestation de niveau',
    demandeId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    etudiant: ETUDIANT,
    anneeUniversitaire: '2026-2027',
    classe: 'Licence 1 SEDU',
    niveau: 'L1',
    filiere: { code: 'SEDU', nom: "Sciences de l'Éducation" },
    departement: 'Département de démonstration',
    complement: 'Mention complémentaire.',
    dateEmission: '2026-12-24',
    ...surcharge,
  };
}

/** Forme produite par l'API (`signerDirection`, S-05). */
function diplome(surcharge: Partial<DonneesDiplome> = {}): DonneesDiplome {
  return {
    diplomeId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    intitule: "Licence en Sciences de l'Éducation",
    mention: 'Assez bien',
    etudiant: ETUDIANT,
    anneeUniversitaire: '2026-2027',
    filiere: { code: 'SEDU', nom: "Sciences de l'Éducation" },
    departement: 'Département de démonstration',
    empreinte: 'a'.repeat(64),
    signatures: {
      departement: { nom: 'Camara', prenom: 'Ibrahima', date: '2026-12-20' },
      direction: { nom: 'Bah', prenom: 'Aissatou', date: '2026-12-24' },
    },
    ...surcharge,
  };
}

function problemes(modele: ModeleDocument<unknown>, d: unknown): string[] {
  try {
    modele.valider(d as Record<string, unknown>);
  } catch (erreur) {
    expect(erreur).toBeInstanceOf(DonneesModeleInvalidesError);
    expect((erreur as Error).message).not.toContain('Diallo');
    return (erreur as DonneesModeleInvalidesError).problemes;
  }
  throw new Error('données acceptées');
}

const brut = (d: object) => d as unknown as Record<string, unknown>;

describe('ATTESTATION_V1 et CERTIFICAT_SCOLARITE_V1', () => {
  it('connus du registre', () => {
    expect(trouverModele('ATTESTATION_V1')).toBe(MODELE_ATTESTATION_V1);
    expect(trouverModele('CERTIFICAT_SCOLARITE_V1')).toBe(MODELE_CERTIFICAT_SCOLARITE_V1);
  });

  it.each([
    'ATTESTATION_NIVEAU',
    'ATTESTATION_INSCRIPTION',
    'ATTESTATION_REINSCRIPTION',
    'ATTESTATION_ORIENTATION',
    'ATTESTATION_SOUTENANCE',
  ])('accepte %s, champs facultatifs à null compris', (type) => {
    const d = attestation({
      type,
      departement: null,
      complement: null,
      etudiant: { ...ETUDIANT, ine: null },
    });
    expect(MODELE_ATTESTATION_V1.valider(brut(d))).toEqual(d);
  });

  it('un certificat ne sort pas du modèle des attestations, ni l’inverse', () => {
    expect(problemes(MODELE_ATTESTATION_V1, attestation({ type: 'CERTIFICAT_SCOLARITE' }))).toEqual([
      'type : valeur hors liste',
    ]);
    expect(problemes(MODELE_CERTIFICAT_SCOLARITE_V1, attestation())).toEqual(['type : valeur hors liste']);
    const certificat = attestation({ type: 'CERTIFICAT_SCOLARITE', libelle: 'Certificat de scolarité' });
    expect(MODELE_CERTIFICAT_SCOLARITE_V1.valider(brut(certificat))).toEqual(certificat);
  });

  it('liste blanche et formats, sans citer les valeurs', () => {
    expect(
      problemes(MODELE_ATTESTATION_V1, {
        ...attestation({ dateEmission: '24/12/2026' }),
        motifDemande: 'Diallo',
        etudiant: { ...ETUDIANT, matricule: null, telephone: 'Diallo' },
        filiere: undefined,
      }),
    ).toEqual([
      'champs inconnus : 1',
      'etudiant : champs inconnus : 1',
      'etudiant.matricule : texte non vide attendu',
      'filiere : objet attendu',
      'filiere.code : texte non vide attendu',
      'filiere.nom : texte non vide attendu',
      'dateEmission : date AAAA-MM-JJ attendu',
    ]);
  });

  it('PDF déterministe, dont le titre est l’intitulé du type demandé', async () => {
    const a = await rendrePdf(MODELE_ATTESTATION_V1, attestation(), ENTETE);
    expect(sha(a)).toBe(sha(await rendrePdf(MODELE_ATTESTATION_V1, attestation(), ENTETE)));
    expect(nombreDePages(a)).toBe(1);
    const autre = await rendrePdf(
      MODELE_ATTESTATION_V1,
      attestation({ libelle: 'Attestation de soutenance' }),
      ENTETE,
    );
    expect(sha(autre)).not.toBe(sha(a));
    expect(MODELE_ATTESTATION_V1.intituler?.(attestation())).toBe('Attestation de niveau');
  });
});

describe('DIPLOME_V1', () => {
  it('connu du registre, accepte la forme produite par l’API', () => {
    expect(trouverModele('DIPLOME_V1')).toBe(MODELE_DIPLOME_V1);
    expect(MODELE_DIPLOME_V1.valider(brut(diplome()))).toEqual(diplome());
    expect(MODELE_DIPLOME_V1.valider(brut(diplome({ mention: null })))).toEqual(diplome({ mention: null }));
  });

  it('refuse un diplôme sans ses deux signatures datées ou sans empreinte', () => {
    const { departement } = diplome().signatures;
    expect(
      problemes(MODELE_DIPLOME_V1, {
        ...diplome({ empreinte: 'xyz' }),
        signatures: { departement: { ...departement, date: null } },
      }),
    ).toEqual(
      expect.arrayContaining([
        'empreinte : empreinte SHA-256 attendu',
        'signatures.departement.date : date AAAA-MM-JJ attendu',
        'signatures.direction : objet attendu',
      ]),
    );
  });

  it('PDF déterministe sur une page, y compris avec un intitulé de longueur maximale', async () => {
    const a = await rendrePdf(MODELE_DIPLOME_V1, diplome(), ENTETE);
    expect(sha(a)).toBe(sha(await rendrePdf(MODELE_DIPLOME_V1, diplome(), ENTETE)));
    const long = diplome({ intitule: 'mot '.repeat(75).trim() });
    expect(nombreDePages(await rendrePdf(MODELE_DIPLOME_V1, long, ENTETE))).toBe(1);
  });
});
