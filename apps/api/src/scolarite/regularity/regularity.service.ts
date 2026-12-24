import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { StatutAbandon, StatutCongeAcademique } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  RegularityStatusMinimalResponseDto,
  RegularityStatusResponseDto,
} from './dto/regularity-status.response.dto';
import { CONFIG_REGULARITE, type ConfigRegularite } from './regularite.config';

/**
 * Rôles qui reçoivent la réponse complète (motif, date du dernier paiement).
 * Tout autre rôle autorisé sur la route (aujourd'hui BIBLIOTHECAIRE) ne reçoit
 * que `{ isRegular }` — spécification Scolarité & Bibliothèque, § 5.
 */
const ROLES_REPONSE_COMPLETE = ['ADMIN', 'SCOLARITE'];

/** Abandons qui bloquent la régularité : tout état sauf la reprise accordée. */
const ABANDONS_BLOQUANTS: readonly StatutAbandon[] = [
  StatutAbandon.CONSTATE,
  StatutAbandon.REPRISE_DEMANDEE,
  StatutAbandon.REPRISE_REFUSEE,
];

/**
 * Vérification de régularité étudiant — règle CLAUDE.md « frais payés, aucun
 * blocage administratif », recalculée par le chantier S-01b (paramètres et
 * hypothèses : `regularite.config.ts`). Un étudiant est régulier si :
 * 1. il a une inscription active (la plus récente) ;
 * 2. le dossier d'inscription de cette année porte une preuve de paiement
 *    Parcoursup en vigueur — les frais d'inscription sont payés sur
 *    parcoursupguinee.org, l'ISSEG n'encaisse rien ;
 * 3. aucun abandon n'est constaté sur cette année sans reprise accordée ;
 * 4. aucun congé académique accordé ne couvre la date du jour (S-06).
 * Les frais de
 * scolarité (`FraisScolarite`) ne sont plus lus : aucun frais n'est encaissé
 * par l'ISSEG (F-01 abandonné).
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
    @Inject(CONFIG_REGULARITE) private readonly config: ConfigRegularite,
  ) {}

  /**
   * Consultation du statut de régularité par un utilisateur (route HTTP).
   *
   * Le statut révèle des informations du dossier étudiant (paiement des frais
   * d'inscription, abandon, date de paiement) : chaque consultation est journalisée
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
      select: {
        id: true,
        inscriptions: {
          where: { estActive: true },
          orderBy: { dateInscription: 'desc' },
          take: 1,
          select: { anneeId: true },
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
    const cle = { etudiantId: etudiant.id, anneeId: inscriptionActive.anneeId };

    const aujourdhui = new Date(new Date().toISOString().slice(0, 10));
    const [preuve, abandon, conge] = await Promise.all([
      this.config.regulariteExigePreuvePaiement
        ? this.prisma.preuvePaiementParcoursup.findFirst({
            where: { annuleeLe: null, dossier: cle },
            select: { datePaiement: true },
          })
        : Promise.resolve(null),
      this.config.regulariteBloqueeParAbandon
        ? this.prisma.abandon.findUnique({
            where: { etudiantId_anneeId: cle },
            select: { statut: true },
          })
        : Promise.resolve(null),
      this.config.regulariteBloqueeParConge
        ? this.prisma.congeAcademique.findFirst({
            where: {
              etudiantId: etudiant.id,
              statut: StatutCongeAcademique.ACCORDE,
              dateDebut: { lte: aujourdhui },
              dateFin: { gte: aujourdhui },
            },
            orderBy: { dateFin: 'desc' },
            select: { dateFin: true },
          })
        : Promise.resolve(null),
    ]);

    if (this.config.regulariteExigePreuvePaiement && !preuve) {
      return {
        isRegular: false,
        reason: "Aucune preuve de paiement Parcoursup constatée pour l'année de l'inscription active.",
      };
    }

    if (abandon && ABANDONS_BLOQUANTS.includes(abandon.statut)) {
      return {
        isRegular: false,
        reason: `Abandon constaté pour l'année de l'inscription active (statut : ${abandon.statut}).`,
      };
    }

    if (conge) {
      return {
        isRegular: false,
        reason: `Congé académique en cours jusqu'au ${conge.dateFin.toISOString().slice(0, 10)}.`,
      };
    }

    this.logger.log(`Régularité vérifiée pour ${matricule} : régulier`);
    return {
      isRegular: true,
      lastPaymentDate: preuve?.datePaiement,
    };
  }
}
