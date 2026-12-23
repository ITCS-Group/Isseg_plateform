import type { PrismaClient } from '@prisma/client';
import type { ConfigRegularite } from '../src/scolarite/regularity/regularite.config';

/** Configuration de régularité par défaut (S-01b) : toutes les règles actives. */
export const CONFIG_REGULARITE_TEST: ConfigRegularite = {
  inscriptionExigePreuvePaiement: true,
  regulariteExigePreuvePaiement: true,
  regulariteBloqueeParAbandon: true,
};

/** Même configuration sans preuve exigée pour INSCRIT (tests antérieurs à S-01b). */
export const CONFIG_REGULARITE_SANS_PREUVE_INSCRIPTION: ConfigRegularite = {
  ...CONFIG_REGULARITE_TEST,
  inscriptionExigePreuvePaiement: false,
};

let compteur = 0;

/**
 * Rend un étudiant régulier pour une année (S-01b) : dossier d'inscription
 * INSCRIT (créé s'il manque) portant une preuve de paiement Parcoursup en
 * vigueur. L'inscription active elle-même reste à la charge du test.
 */
export async function constaterPaiementTest(
  prisma: PrismaClient,
  cle: { etudiantId: string; anneeId: string; classeId: string },
  saisieParId: string,
  datePaiement = new Date(Date.UTC(2026, 9, 5)),
): Promise<{ dossierId: string; preuveId: string }> {
  const dossier = await prisma.dossierInscription.upsert({
    where: { etudiantId_anneeId: { etudiantId: cle.etudiantId, anneeId: cle.anneeId } },
    update: {},
    create: { ...cle, documentsFournis: [], statutDossier: 'INSCRIT' },
  });
  const reference = `TEST-RECU-${Date.now()}-${compteur++}`;
  const preuve = await prisma.preuvePaiementParcoursup.create({
    data: {
      dossierId: dossier.id,
      referenceRecu: reference,
      datePaiement,
      saisieParId,
      referenceEnVigueur: reference,
      dossierEnVigueurId: dossier.id,
    },
  });
  return { dossierId: dossier.id, preuveId: preuve.id };
}
