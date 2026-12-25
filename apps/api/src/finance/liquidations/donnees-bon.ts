import type { Prisma } from '@prisma/client';

/** Modèle du bon de liquidation, connu du worker (F-04b). */
export const MODELE_LIQUIDATION = 'LIQUIDATION_V1';

/**
 * Données du bon de liquidation. CONTRAT avec le modèle `LIQUIDATION_V1` du
 * worker (`DonneesLiquidation`, apps/worker/src/documents-pdf/modeles.ts) :
 * le worker refuse tout champ inconnu et ne calcule rien. Montants en GNF, en
 * texte à deux décimales. Le numéro et la date sont ceux du document.
 */
export interface DonneesBonLiquidation {
  engagement: {
    numero: string;
    objet: string;
    beneficiaire: string;
    typeDepense: string | null;
    imputationBudgetaire: string | null;
    montant: string;
  };
  montant: string;
  /** Cumul liquidé, cette liquidation comprise. */
  cumulLiquide: string;
  resteALiquider: string;
  observations: string | null;
  etabliPar: { nom: string; prenom: string };
}

export interface SourceBonLiquidation {
  engagement: {
    numero: string;
    objet: string;
    beneficiaire: string;
    imputationBudgetaire: string | null;
    montant: Prisma.Decimal;
    typeDepense: { libelle: string } | null;
  };
  montant: Prisma.Decimal;
  /** Cumul des liquidations déjà établies (mandats non annulés). */
  dejaLiquide: Prisma.Decimal;
  observations: string | null;
  auteur: { nom: string; prenom: string };
}

/** Le modèle refuse un texte vide : absent plutôt que vide. */
function texteOuNull(valeur: string | null): string | null {
  return valeur?.trim() ? valeur.trim() : null;
}

/** Situation figée au moment où la liquidation est établie. */
export function construireDonneesBon(source: SourceBonLiquidation): DonneesBonLiquidation {
  const { engagement, montant, dejaLiquide, auteur } = source;
  const cumul = dejaLiquide.plus(montant);
  return {
    engagement: {
      numero: engagement.numero,
      objet: engagement.objet,
      beneficiaire: engagement.beneficiaire,
      typeDepense: texteOuNull(engagement.typeDepense?.libelle ?? null),
      imputationBudgetaire: texteOuNull(engagement.imputationBudgetaire),
      montant: engagement.montant.toFixed(2),
    },
    montant: montant.toFixed(2),
    cumulLiquide: cumul.toFixed(2),
    resteALiquider: engagement.montant.minus(cumul).toFixed(2),
    observations: texteOuNull(source.observations),
    etabliPar: { nom: auteur.nom, prenom: auteur.prenom },
  };
}
