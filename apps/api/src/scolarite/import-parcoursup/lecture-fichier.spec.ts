import { lireConfigImportParcoursup } from './import-parcoursup.config';
import { lireFichier } from './lecture-fichier';

const CONFIG = lireConfigImportParcoursup({});
const ENTETE = 'INE;Nom;Prénom;E-mail;Date de naissance;Classe;Rang';
const LIGNE = 'I-1;Diallo;Aïssatou;a@t.gn;14/03/2005;L1-A;12';
const lire = (texte: string, encodage: BufferEncoding = 'utf8') =>
  lireFichier(Buffer.from(texte, encodage), CONFIG);

describe('Lecture d’un export Parcoursup (S-02)', () => {
  it('reconnaît les colonnes quels que soient casse, accents et ordre ; signale les autres', () => {
    const lu = lire('PRENOM;nom ;ine;Courriel;né le;Rang\nAwa;Bah;I-9;b@t.gn;2004-01-02;3\n');
    expect(lu.colonnesReconnues).toEqual({
      prenom: 'PRENOM',
      nom: 'nom',
      ine: 'ine',
      email: 'Courriel',
      dateNaissance: 'né le',
    });
    expect(lu.colonnesIgnorees).toEqual(['Rang']);
    expect(lu.lignes).toEqual([
      {
        numero: 2,
        decalee: false,
        valeurs: {
          ine: 'I-9',
          nom: 'Bah',
          prenom: 'Awa',
          email: 'b@t.gn',
          dateNaissance: '2004-01-02',
          telephone: null,
          classe: null,
        },
      },
    ]);
  });

  it.each([
    ['UTF-8 avec BOM', Buffer.from(`\uFEFF${ENTETE}\r\n${LIGNE}\r\n`, 'utf8')],
    ['Windows-1252', Buffer.from(`${ENTETE}\r\n${LIGNE}\r\n`, 'latin1')],
    ['UTF-16', Buffer.from(`\uFEFF${ENTETE}\r\n${LIGNE}\r\n`.replace(/;/g, '\t'), 'utf16le')],
    ['virgules', Buffer.from(`${ENTETE}\n${LIGNE}`.replace(/;/g, ','), 'utf8')],
    ['directive sep=', Buffer.from(`sep=;\r\n${ENTETE}\r\n${LIGNE}`, 'utf8')],
  ])('%s', (cas, contenu) => {
    const { lignes } = lireFichier(contenu, CONFIG);
    expect(lignes).toHaveLength(1);
    expect(lignes[0].valeurs).toMatchObject({ prenom: 'Aïssatou', classe: 'L1-A' });
    expect(lignes[0].numero).toBe(cas === 'directive sep=' ? 3 : 2);
  });

  it('guillemets, séparateur et retour à la ligne dans une valeur, lignes vides, numéros', () => {
    const lu = lire(`${ENTETE}\nI-1;"Di;al""lo";"Aï\nssa";a@t.gn;x;;\n;;;;;;\n\nI-2;B;C;c@t.gn;x;;`);
    expect(lu.lignes.map((l) => l.numero)).toEqual([2, 6]);
    expect(lu.lignes[0].valeurs).toMatchObject({ nom: 'Di;al"lo', prenom: 'Aï\nssa' });
  });

  it('signale une ligne décalée (plus de valeurs que de colonnes)', () => {
    const lu = lire(`${ENTETE}\n${LIGNE};en trop\n${LIGNE};;`);
    expect(lu.lignes.map((l) => l.decalee)).toEqual([true, false]);
  });

  it.each([
    ['fichier vide', Buffer.alloc(0), 400],
    ['classeur xlsx', Buffer.from('PK\u0003\u0004abc'), 415],
    ['contenu binaire', Buffer.from([0x41, 0, 0x42, 0]), 415],
    ['colonnes absentes', Buffer.from('Nom;Prénom\nA;B'), 422],
    ['colonne en double', Buffer.from(`${ENTETE};Courriel\n${LIGNE};x`), 422],
    ['en-tête seul', Buffer.from(ENTETE), 422],
    ['guillemet non refermé', Buffer.from(`${ENTETE}\n"I-1;Diallo`), 422],
  ])('%s → refus', (_cas, contenu, statut) => {
    expect(() => lireFichier(contenu, CONFIG)).toThrow(expect.objectContaining({ status: statut }));
  });

  it('nomme les colonnes absentes et borne le nombre de lignes', () => {
    expect(() => lire('Nom;Prénom\nA;B')).toThrow(/INE \(en-tête : INE ou .*date de naissance/);
    expect(() =>
      lireFichier(Buffer.from(`${ENTETE}\n${LIGNE}\n${LIGNE}`), { ...CONFIG, lignesMax: 1 }),
    ).toThrow(/2 lignes, 1 au plus/);
  });
});
