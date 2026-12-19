import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { StatutPaiement, StatutTransaction } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  RegularityStatusMinimalResponseDto,
  RegularityStatusResponseDto,
} from './dto/regularity-status.response.dto';

/**
 * Rôles qui reçoivent la réponse complète (motif, date du dernier paiement).
 * Tout autre rôle autorisé sur la route (aujourd'hui BIBLIOTHECAIRE) ne reçoit
 * que `{ isRegular }` — spécification Scolarité & Bibliothèque, § 5.
 */
const ROLES_REPONSE_COMPLETE = ['ADMIN', 'SCOLARITE'];

/**
 * Vérification de régularité étudiant — règle CLAUDE.md § Student Regularity :
 * "fees paid, no administrative holds". Seule la donnée de frais de
 * scolarité (FraisScolarite/Transaction) existe réellement dans le schéma
 * à ce jour — aucun autre type de blocage (bibliothèque, discipline) n'est
 * modélisé, donc aucune autre logique n'est inventée ici.
 *
 * Consommé en interne (injection directe, pas HTTP) par d'autres modules
 * du même monolithe — ex. Bibliothèque avant un prêt — via RegularityModule.
 */
@Injectable()
export class RegularityService {
  private readonly logger = new Logger(RegularityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Consultation du statut de régularité par un utilisateur (route HTTP).
   *
   * Le statut révèle des informations financières (frais non soldés, montant
   * restant, date du dernier paiement) : chaque consultation est journalisée
   * (règle § 5.3 de `docs/REGLES_IMPLEMENTATION.md`), une entrée `READ` par
   * requête, avec le matricule consulté comme `entityId`.
   *
   * L'audit est écrit hors transaction (simple lecture) avec `this.prisma`,
   * APRÈS le calcul et AVANT de rendre le résultat. Si l'écriture échoue,
   * l'exception remonte : la consultation est refusée plutôt que non tracée.
   * Un matricule inconnu (404) ne révèle aucune donnée financière et n'est
   * donc pas journalisé.
   *
   * La réponse dépend des rôles de l'utilisateur : ADMIN et SCOLARITE
   * reçoivent le statut complet ; tout autre rôle autorisé ne reçoit que
   * `{ isRegular }`, objet construit explicitement (pas de suppression de
   * clés) pour qu'aucun champ ajouté plus tard ne fuite par défaut. Le
   * journal ne contient jamais le motif, quel que soit le rôle.
   *
   * Les appels internes au monolithe (ex. Bibliothèque avant un prêt) passent
   * par `checkRegularity` sans journal de consultation : ce sont des contrôles
   * automatiques dont le résultat n'est pas montré tel quel, et la mutation
   * qu'ils conditionnent est elle-même auditée.
   */
  async consultRegularity(
    matricule: string,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<RegularityStatusResponseDto | RegularityStatusMinimalResponseDto> {
    const statut = await this.checkRegularity(matricule);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'RegulariteEtudiant',
      entityId: matricule,
      actorId: user.id,
      details: { isRegular: statut.isRegular },
    });

    const reponseComplete = user.roles.some((role) => ROLES_REPONSE_COMPLETE.includes(role));
    if (reponseComplete) {
      return statut;
    }

    const reponseMinimale: RegularityStatusMinimalResponseDto = { isRegular: statut.isRegular };
    return reponseMinimale;
  }

  async checkRegularity(matricule: string): Promise<RegularityStatusResponseDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { matriculeUnique: matricule },
      include: {
        inscriptions: {
          where: { estActive: true },
          orderBy: { dateInscription: 'desc' },
          take: 1,
          include: {
            frais: {
              include: {
                transactions: {
                  where: { statut: StatutTransaction.COMPLETEE },
                  orderBy: { dateTransaction: 'desc' },
                  take: 1,
                },
              },
            },
          },
        },
      },
    });

    if (!etudiant) {
      throw new NotFoundException(`Étudiant introuvable (matricule: ${matricule})`);
    }

    const inscriptionActive = etudiant.inscriptions[0];
    if (!inscriptionActive) {
      return {
        isRegular: false,
        reason: 'Aucune inscription active trouvée pour cet étudiant.',
      };
    }

    const frais = inscriptionActive.frais;
    if (!frais) {
      return {
        isRegular: false,
        reason: "Aucun dossier de frais de scolarité enregistré pour l'inscription active.",
      };
    }

    if (frais.statutPaiement !== StatutPaiement.PAYE) {
      const montantRestant = Number(frais.montantTotal) - Number(frais.montantPaye);
      return {
        isRegular: false,
        reason: `Frais de scolarité non soldés (${montantRestant} GNF restant, statut: ${frais.statutPaiement}).`,
      };
    }

    const dernierPaiement = frais.transactions[0];
    this.logger.log(`Régularité vérifiée pour ${matricule} : régulier`);

    return {
      isRegular: true,
      lastPaymentDate: dernierPaiement?.dateTransaction,
    };
  }
}
