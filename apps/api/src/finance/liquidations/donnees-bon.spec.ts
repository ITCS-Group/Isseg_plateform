import { Prisma } from '@prisma/client';
import { construireDonneesBon, type SourceBonLiquidation } from './donnees-bon';

const D = (v: string) => new Prisma.Decimal(v);

const source = (): SourceBonLiquidation => ({
  engagement: {
    numero: 'ENG-2026-00012',
    objet: 'Fournitures de bureau',
    beneficiaire: 'Papeterie du Centre',
    imputationBudgetaire: 'Chapitre 2',
    montant: D('1500000'),
    typeDepense: { libelle: 'Fournitures' },
  },
  montant: D('750000.5'),
  dejaLiquide: D('250000'),
  observations: 'Service fait',
  auteur: { nom: 'Diallo', prenom: 'Mariama' },
});

describe('construireDonneesBon (contrat du modèle LIQUIDATION_V1)', () => {
  it('champs exacts attendus par le worker, montants à deux décimales', () => {
    expect(construireDonneesBon(source())).toEqual({
      engagement: {
        numero: 'ENG-2026-00012',
        objet: 'Fournitures de bureau',
        beneficiaire: 'Papeterie du Centre',
        typeDepense: 'Fournitures',
        imputationBudgetaire: 'Chapitre 2',
        montant: '1500000.00',
      },
      montant: '750000.50',
      cumulLiquide: '1000000.50',
      resteALiquider: '499999.50',
      observations: 'Service fait',
      etabliPar: { nom: 'Diallo', prenom: 'Mariama' },
    });
  });

  it('champs facultatifs absents ou vides : null, jamais un texte vide', () => {
    const s = source();
    const donnees = construireDonneesBon({
      ...s,
      engagement: { ...s.engagement, typeDepense: null, imputationBudgetaire: ' ' },
      observations: null,
    });
    expect(donnees.engagement).toMatchObject({ typeDepense: null, imputationBudgetaire: null });
    expect(donnees.observations).toBeNull();
  });

  it('grands montants sans notation exponentielle', () => {
    const s = source();
    const donnees = construireDonneesBon({
      ...s,
      engagement: { ...s.engagement, montant: D('9999999999999.99') },
      montant: D('9999999999999.99'),
      dejaLiquide: D('0'),
    });
    expect(donnees.cumulLiquide).toBe('9999999999999.99');
    expect(donnees.resteALiquider).toBe('0.00');
  });
});
