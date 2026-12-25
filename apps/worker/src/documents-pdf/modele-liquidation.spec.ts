import { createHash } from 'node:crypto';
import {
  type DonneesLiquidation,
  DonneesModeleInvalidesError,
  MODELE_LIQUIDATION_V1,
  montantGnf,
  trouverModele,
} from './modeles';
import { rendrePdf } from './rendu-pdf';

const ENTETE = {
  numero: 'LIQ-2026-00001',
  demandeLe: new Date('2026-12-24T10:00:00Z'),
  urlVerification: `https://isseg.example/api/v1/documents/verification/${'A'.repeat(32)}`,
};

const sha = (contenu: Buffer) => createHash('sha256').update(contenu).digest('hex');
const nombreDePages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

function donnees(surcharge: Partial<DonneesLiquidation> = {}): DonneesLiquidation {
  return {
    engagement: {
      numero: 'ENG-2026-00012',
      objet: 'Achat de fournitures de bureau',
      beneficiaire: 'Papeterie du Centre',
      typeDepense: 'Fournitures',
      imputationBudgetaire: 'Chapitre 2, article 4',
      montant: '1500000.00',
    },
    montant: '750000.00',
    cumulLiquide: '1000000.00',
    resteALiquider: '500000.00',
    observations: 'Service fait, facture jointe.',
    etabliPar: { nom: 'Diallo', prenom: 'Mariama' },
    ...surcharge,
  };
}

const valider = (d: unknown) => MODELE_LIQUIDATION_V1.valider(d as Record<string, unknown>);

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

describe('LIQUIDATION_V1 : validation', () => {
  it('connu du registre', () => {
    expect(trouverModele('LIQUIDATION_V1')).toBe(MODELE_LIQUIDATION_V1);
  });

  it('accepte des données complètes, et les champs facultatifs à null', () => {
    expect(valider(donnees())).toEqual(donnees());
    const minimales = donnees({
      engagement: { ...donnees().engagement, typeDepense: null, imputationBudgetaire: null },
      observations: null,
    });
    expect(valider(minimales)).toEqual(minimales);
  });

  it('liste blanche à chaque niveau, sans citer les valeurs', () => {
    expect(
      problemes({
        ...donnees(),
        intrus: 'Diallo',
        engagement: { ...donnees().engagement, banque: 'Diallo' },
        etabliPar: { ...donnees().etabliPar, email: 'Diallo' },
      }),
    ).toEqual(['champs inconnus : 1', 'engagement : champs inconnus : 1', 'etabliPar : champs inconnus : 1']);
  });

  it('montants : texte à deux décimales, ni nombre, ni négatif, ni virgule', () => {
    expect(
      problemes({
        ...donnees({ cumulLiquide: '-1.00', resteALiquider: '10,00' }),
        engagement: { ...donnees().engagement, montant: '1500000' },
        montant: 750000,
      }),
    ).toEqual([
      'engagement.montant : montant à deux décimales attendu',
      'montant : montant à deux décimales attendu',
      'cumulLiquide : montant à deux décimales attendu',
      'resteALiquider : montant à deux décimales attendu',
    ]);
  });

  it('refuse un champ obligatoire vide et un sous-objet absent', () => {
    expect(problemes(donnees({ engagement: { ...donnees().engagement, numero: ' ' } }))).toEqual([
      'engagement.numero : texte non vide attendu',
    ]);
    const { etabliPar: _e, ...sansAuteur } = donnees();
    expect(problemes(sansAuteur)).toContain('etabliPar : objet attendu');
  });
});

describe('LIQUIDATION_V1 : rendu', () => {
  it('produit un PDF déterministe, sur une page', async () => {
    const a = await rendrePdf(MODELE_LIQUIDATION_V1, valider(donnees()), ENTETE);
    const b = await rendrePdf(MODELE_LIQUIDATION_V1, valider(donnees()), ENTETE);
    expect(a.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(sha(a)).toBe(sha(b));
    expect(nombreDePages(a)).toBe(1);
  });

  it('textes et montants aux tailles maximales acceptées par l’API', async () => {
    const extremes = donnees({
      engagement: {
        numero: 'E'.repeat(50),
        objet: 'objet '.repeat(83),
        beneficiaire: 'nom '.repeat(75),
        typeDepense: 'type '.repeat(40),
        imputationBudgetaire: 'imput '.repeat(16),
        montant: '9999999999999.99',
      },
      montant: '9999999999999.99',
      observations: 'ligne\n'.repeat(160),
    });
    const pdf = await rendrePdf(MODELE_LIQUIDATION_V1, valider(extremes), ENTETE);
    expect(nombreDePages(pdf)).toBeGreaterThan(1);
  });
});

describe('montantGnf', () => {
  it.each([
    ['0.00', '0,00 GNF'],
    ['999.50', '999,50 GNF'],
    ['1500000.00', '1 500 000,00 GNF'],
    ['9999999999999.99', '9 999 999 999 999,99 GNF'],
  ])('%s', (entree, attendu) => {
    expect(montantGnf(entree).replace(/\u00a0/g, ' ')).toBe(attendu);
  });
});
