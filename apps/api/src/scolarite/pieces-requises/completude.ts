import type { Prisma, TypeDossierInscription } from '@prisma/client';

/** Ce qu'il faut savoir d'un dossier pour en déduire les pièces requises. */
export interface DossierPourPieces {
  id: string;
  typeDossier: TypeDossierInscription;
  filiereId: string;
}

/**
 * Pièces requises applicables à un dossier (S-03) : actives, du type du
 * dossier, communes à toutes les filières ou propres à la sienne.
 */
export function filtrePiecesApplicables(
  dossier: Omit<DossierPourPieces, 'id'>,
): Prisma.PieceRequiseWhereInput {
  return {
    actif: true,
    typeDossier: dossier.typeDossier,
    OR: [{ filiereId: null }, { filiereId: dossier.filiereId }],
  };
}

/**
 * Pièces obligatoires applicables sans constat en vigueur, dans l'ordre du
 * référentiel. Lue dans la transaction de l'appelant : le contrôle de
 * complétude des transitions (SOUMIS, INSCRIT) la lance après le verrou de
 * la ligne du dossier, que prennent aussi le constat et le retrait d'une
 * pièce, de sorte qu'aucun retrait concurrent ne lui échappe.
 */
export async function piecesObligatoiresManquantes(
  tx: Prisma.TransactionClient,
  dossier: DossierPourPieces,
): Promise<Array<{ id: string; code: string; libelle: string }>> {
  return tx.pieceRequise.findMany({
    where: {
      ...filtrePiecesApplicables(dossier),
      obligatoire: true,
      pieces: { none: { dossierEnVigueurId: dossier.id } },
    },
    select: { id: true, code: true, libelle: true },
    orderBy: [{ ordre: 'asc' }, { code: 'asc' }],
  });
}
