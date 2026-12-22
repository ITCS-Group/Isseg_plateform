import {
  assainirNomFichier,
  detecterType,
  NOM_FICHIER_MAX,
  normaliserTypeMime,
} from './signature-fichier';

const PDF = Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj\n', 'latin1');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

describe('detecterType', () => {
  it.each([
    [PDF, 'application/pdf', 'pdf'],
    [JPEG, 'image/jpeg', 'jpg'],
    [PNG, 'image/png', 'png'],
  ])('reconnaît la signature %#', (contenu, typeMime, extension) => {
    expect(detecterType(contenu)).toEqual({ typeMime, extension });
  });

  it.each([
    ['un exécutable Windows', Buffer.from('MZ\x90\x00\x03', 'latin1')],
    ['du HTML', Buffer.from('<html><script>alert(1)</script>')],
    ['un en-tête tronqué', Buffer.from('%PD')],
    ['un contenu vide', Buffer.alloc(0)],
  ])('ne reconnaît pas %s', (_libelle, contenu) => {
    expect(detecterType(contenu)).toBeNull();
  });
});

describe('normaliserTypeMime', () => {
  it.each([
    ['Application/PDF', 'application/pdf'],
    ['image/jpg', 'image/jpeg'],
    ['image/pjpeg', 'image/jpeg'],
    ['image/png; charset=binary', 'image/png'],
    [undefined, ''],
  ])('%p → %p', (entree, attendu) => {
    expect(normaliserTypeMime(entree)).toBe(attendu);
  });
});

describe('assainirNomFichier', () => {
  it.each([
    ['../../etc/passwd', 'passwd'],
    ['C:\\Users\\x\\releve.pdf', 'releve.pdf'],
    ['..', 'fichier'],
    ['.htaccess', 'htaccess'],
    ['', 'fichier'],
    [undefined, 'fichier'],
    ['  rapport\tfinal  .pdf  ', 'rapport final .pdf'],
    ['a<b>c:d"e|f?g*.pdf', 'abcdefg.pdf'],
    ['nul\u0000octet.pdf', 'nuloctet.pdf'],
    // Inversion droite-gauche : « facture‮fdp.exe » s'afficherait « facture exe.pdf ».
    ['facture\u202Efdp.exe', 'facturefdp.exe'],
  ])('%p → %p', (brut, attendu) => {
    expect(assainirNomFichier(brut)).toBe(attendu);
  });

  it('répare un nom UTF-8 décodé en latin1 par le décodeur multipart', () => {
    const latin1 = Buffer.from('relevé été.pdf', 'utf8').toString('latin1');
    expect(assainirNomFichier(latin1)).toBe('relevé été.pdf');
  });

  it('conserve un nom déjà correctement décodé', () => {
    expect(assainirNomFichier('relevé.pdf')).toBe('relevé.pdf');
    expect(assainirNomFichier('معهد.pdf')).toBe('معهد.pdf');
  });

  it('borne la longueur en conservant l’extension', () => {
    const nom = assainirNomFichier(`${'é'.repeat(500)}.pdf`);
    expect(Array.from(nom)).toHaveLength(NOM_FICHIER_MAX);
    expect(nom.endsWith('.pdf')).toBe(true);
  });
});
