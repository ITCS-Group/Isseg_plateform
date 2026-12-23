import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { anneeCivile, formaterNumero } from './numerotation';

/** Numéro attribué par `NumerotationService.attribuer`. */
export interface NumeroAttribue {
  registreId: string;
  annee: number;
  sequence: number;
  numero: string;
}

/**
 * Attribution de numéros contrôlés (chantier B-06a), réutilisable par tout
 * module qui numérote une pièce (relevés N-08, attestations, courrier…).
 *
 * Garanties :
 * - **aucun doublon** : l'incrément du compteur est un seul
 *   `INSERT … ON CONFLICT DO UPDATE … RETURNING`, qui verrouille la ligne
 *   (registre, année) jusqu'à la fin de la transaction ; deux attributions
 *   simultanées sont sérialisées par PostgreSQL. La contrainte unique
 *   (registre, année, séquence) de `DocumentGenere` le garantit en second
 *   rideau ;
 * - **aucun trou silencieux** : l'incrément est fait dans la transaction de
 *   l'appelant (`tx` obligatoire, comme `AuditService.record`) ; si la
 *   création de la pièce échoue, la transaction est annulée et le numéro avec
 *   elle. Un numéro n'est donc consommé que par une pièce effectivement
 *   enregistrée.
 *
 * Contrepartie : la ligne du compteur reste verrouillée jusqu'au commit ;
 * l'appelant garde des transactions courtes (pas d'appel réseau dedans).
 */
@Injectable()
export class NumerotationService {
  async attribuer(
    tx: Prisma.TransactionClient,
    codeRegistre: string,
    date: Date,
  ): Promise<NumeroAttribue> {
    const registre = await tx.registreNumerotation.findUnique({
      where: { code: codeRegistre },
      select: { id: true, prefixe: true, chiffres: true, actif: true },
    });
    if (!registre) {
      throw new NotFoundException(`Registre de numérotation ${codeRegistre} introuvable`);
    }
    if (!registre.actif) {
      throw new ConflictException(`Registre de numérotation ${codeRegistre} inactif`);
    }

    const annee = anneeCivile(date);
    const lignes = await tx.$queryRaw<Array<{ dernier: number }>>`
      INSERT INTO "CompteurNumerotation" ("registreId", "annee", "dernier", "updatedAt")
      VALUES (${registre.id}, ${annee}, 1, NOW())
      ON CONFLICT ("registreId", "annee")
      DO UPDATE SET "dernier" = "CompteurNumerotation"."dernier" + 1, "updatedAt" = NOW()
      RETURNING "dernier"`;
    const sequence = Number(lignes[0].dernier);

    return {
      registreId: registre.id,
      annee,
      sequence,
      numero: formaterNumero(registre.prefixe, annee, sequence, registre.chiffres),
    };
  }
}
