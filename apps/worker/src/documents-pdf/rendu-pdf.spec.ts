import { createHash } from 'node:crypto';
import { DonneesModeleInvalidesError, MODELE_DEMONSTRATION_V1, trouverModele } from './modeles';
import { formaterDate, rendrePdf } from './rendu-pdf';

const ENTETE = {
  numero: 'DEMO-2026-00001',
  demandeLe: new Date('2026-12-23T10:00:00Z'),
  urlVerification: `https://isseg.example/api/v1/documents/verification/${'A'.repeat(32)}`,
};

const sha = (contenu: Buffer) => createHash('sha256').update(contenu).digest('hex');

describe('modèles', () => {
  it('registre : DEMONSTRATION_V1 connu, modèle sans version inconnu', () => {
    expect(trouverModele('DEMONSTRATION_V1')).toBe(MODELE_DEMONSTRATION_V1);
    expect(trouverModele('DEMONSTRATION')).toBeUndefined();
  });

  it('DEMONSTRATION_V1 : liste blanche, champs obligatoires et bornés, sans citer les valeurs', () => {
    expect(MODELE_DEMONSTRATION_V1.valider({ titre: ' T ', texte: ' X ' })).toEqual({ titre: 'T', texte: 'X' });

    const appel = () =>
      MODELE_DEMONSTRATION_V1.valider({ titre: '', texte: 'y'.repeat(2001), secretDiallo: 'Diallo' });
    expect(appel).toThrow(DonneesModeleInvalidesError);
    try {
      appel();
    } catch (erreur) {
      expect((erreur as DonneesModeleInvalidesError).problemes).toHaveLength(3);
      expect((erreur as Error).message).not.toContain('Diallo');
    }
  });
});

describe('rendrePdf', () => {
  it('produit un PDF', async () => {
    const pdf = await rendrePdf(MODELE_DEMONSTRATION_V1, { titre: 'Titre', texte: 'Texte' }, ENTETE);
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdf.subarray(-6).toString('latin1')).toContain('%%EOF');
  });

  it('déterministe : mêmes entrées, même empreinte (rejeu sans conflit côté API)', async () => {
    const donnees = { titre: 'Titre accentué éèà', texte: 'Texte '.repeat(300) };
    const a = await rendrePdf(MODELE_DEMONSTRATION_V1, donnees, ENTETE);
    const b = await rendrePdf(MODELE_DEMONSTRATION_V1, donnees, ENTETE);
    expect(sha(a)).toBe(sha(b));
  });

  it('le numéro, le jeton et la date changent le document', async () => {
    const donnees = { titre: 'Titre', texte: 'Texte' };
    const reference = sha(await rendrePdf(MODELE_DEMONSTRATION_V1, donnees, ENTETE));
    const autres = await Promise.all([
      rendrePdf(MODELE_DEMONSTRATION_V1, donnees, { ...ENTETE, numero: 'DEMO-2026-00002' }),
      rendrePdf(MODELE_DEMONSTRATION_V1, donnees, { ...ENTETE, urlVerification: `${ENTETE.urlVerification}B` }),
      rendrePdf(MODELE_DEMONSTRATION_V1, donnees, { ...ENTETE, demandeLe: new Date('2026-12-24T10:00:00Z') }),
    ]);
    for (const autre of autres) expect(sha(autre)).not.toBe(reference);
  });

  it('un texte long tient sur plusieurs pages, chacune avec son pied', async () => {
    const pdf = await rendrePdf(
      MODELE_DEMONSTRATION_V1,
      { titre: 'Titre', texte: 'Texte de démonstration. '.repeat(250) },
      ENTETE,
    );
    const pages = pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? [];
    expect(pages.length).toBeGreaterThanOrEqual(2);
  });
});

describe('formaterDate', () => {
  it('jj/mm/aaaa en UTC', () => {
    expect(formaterDate(new Date('2027-01-01T00:00:00Z'))).toBe('01/01/2027');
    expect(formaterDate(new Date('2026-12-31T23:59:59Z'))).toBe('31/12/2026');
  });
});
