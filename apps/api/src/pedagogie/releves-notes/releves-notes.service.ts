import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import {
  EtapeCircuitNotes,
  Prisma,
  SessionNotes,
  StatutCorrectionNotes,
  StatutDocumentGenere,
  StatutReclamationNotes,
} from '@prisma/client';
import { metaPagination } from '../../academic/academic.helpers';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { DocumentsService, type DocumentPourLecture } from '../../documents/documents.service';
import { RegularityService } from '../../scolarite/regularity/regularity.service';
import {
  echeanceReclamation,
  type ConfigReclamationsNotes,
} from '../reclamations-notes/reclamations-notes.config';
import { ParametresCalculService } from '../resultats-annuels/parametres-calcul.service';
import { ResultatsAnnuelsService } from '../resultats-annuels/resultats-annuels.service';
import {
  construireDonneesReleve,
  ENTITE_RELEVE_NOTES,
  MODELE_RELEVE_NOTES,
  REGISTRE_RELEVE_NOTES,
} from './donnees-releve';
import type {
  DemandeReleveResponseDto,
  ListRelevesEtudiantQueryDto,
  PaginatedRelevesNotesResponseDto,
  ReleveNotesResponseDto,
} from './dto/releves-notes.dto';
import type { PaginationDto } from '../../common/dto/pagination.dto';

/** Jeton d'injection de la période de réclamation (`configuration.ts` → `reclamationsNotes`). */
export const CONFIG_RELEVES_RECLAMATIONS = Symbol('CONFIG_RELEVES_RECLAMATIONS');

/**
 * Rôle qui délivre les relevés de tout étudiant et les lit. HYPOTHÈSE V1 :
 * la Scolarité seule (délivrance des documents officiels, CLAUDE.md § RBAC) ;
 * ni ADMIN (moindre privilège : notes nominatives) ni les rôles de
 * département, qui consultent déjà les résultats (N-07).
 */
export const ROLE_DELIVRANCE_RELEVES = 'SCOLARITE';

/** Délai de la transaction d'une demande : calcul des résultats sous verrou. */
const DELAI_TRANSACTION_MS = 15_000;

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

const INSCRIPTION_SELECT = {
  id: true,
  etudiantId: true,
  anneeId: true,
  classeId: true,
  etudiant: {
    select: {
      matriculeUnique: true,
      ine: true,
      dateNaissance: true,
      utilisateur: { select: { nom: true, prenom: true } },
    },
  },
  anneeUniversitaire: { select: { libelle: true } },
  classe: {
    select: { libelle: true, niveau: true, filiereId: true, filiere: { select: { code: true, nom: true } } },
  },
} satisfies Prisma.InscriptionSelect;

type InscriptionRow = Prisma.InscriptionGetPayload<{ select: typeof INSCRIPTION_SELECT }>;

const DOCUMENT_SELECT = {
  id: true,
  numero: true,
  statut: true,
  entityId: true,
  demandeLe: true,
  genereLe: true,
  fichierId: true,
  revoqueLe: true,
} satisfies Prisma.DocumentGenereSelect;

type DocumentRow = Prisma.DocumentGenereGetPayload<{ select: typeof DOCUMENT_SELECT }>;

interface LotVerrouille {
  id: string;
  coursClasseId: string;
  session: SessionNotes;
  etapeCourante: EtapeCircuitNotes;
  publieLe: Date | null;
}

/**
 * Relevés de notes annuels (chantier N-08), produits par le socle des
 * documents numérotés (B-06) : un relevé est un `DocumentGenere` du registre
 * `RELEVE_NOTES`, modèle `RELEVE_NOTES_V1`, rattaché à l'inscription de
 * l'étudiant pour l'année. Ses données (résultats N-07) sont figées à la
 * demande ; le worker en fait un PDF vérifiable par QR code.
 *
 * Conditions de délivrance (HYPOTHÈSES V1, documentées dans
 * STATUT_MODULES.md) :
 * - résultats de l'année complets : tous les cours calculés (N-07) ;
 * - résultats clôturés pour l'étudiant (REGLES § 6.1 : « les résultats ne
 *   sont clôturés qu'à la fin de la période de réclamation ») : période de
 *   réclamation terminée pour chaque lot publié, aucune réclamation de
 *   l'étudiant à instruire ou fondée non soldée (N-05), aucune correction en
 *   attente sur ses notes (N-06), aucun rattrapage en cours sur une de ses
 *   dettes ;
 * - étudiant régulier (CLAUDE.md : « recevoir des relevés de notes »), avec
 *   un matricule ISSEG.
 *
 * Des résultats identiques désignent le même relevé (aucun nouveau numéro) ;
 * des résultats différents (ex. après une correction N-06) donnent un
 * nouveau relevé qui indique le numéro de celui qu'il remplace, et les
 * relevés antérieurs de l'année sont révoqués (B-06c). Un relevé révoqué
 * n'est jamais réutilisé.
 */
@Injectable()
export class RelevesNotesService implements OnModuleInit {
  private readonly logger = new Logger(RelevesNotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly resultats: ResultatsAnnuelsService,
    private readonly parametres: ParametresCalculService,
    private readonly regularite: RegularityService,
    private readonly documents: DocumentsService,
    @Inject(CONFIG_RELEVES_RECLAMATIONS) private readonly configReclamations: ConfigReclamationsNotes,
  ) {}

  /**
   * Lecture d'un relevé (métadonnées et PDF) : la Scolarité, et l'étudiant
   * pour les siens. Le demandeur le lit déjà (règle du socle B-06).
   */
  onModuleInit(): void {
    this.documents.enregistrerRegleLecture(MODELE_RELEVE_NOTES, (utilisateur, document) =>
      this.peutLire(utilisateur, document),
    );
  }

  // ── Demandes ─────────────────────────────────────────────────────────────

  /** Relevé demandé par la Scolarité pour un étudiant. */
  demanderPourEtudiant(
    etudiantId: string,
    anneeId: string,
    user: Appelant,
  ): Promise<DemandeReleveResponseDto> {
    return this.demander(etudiantId, anneeId, user);
  }

  /** Relevé demandé par l'étudiant connecté, pour lui-même. */
  async demanderMonReleve(anneeId: string, user: Appelant): Promise<DemandeReleveResponseDto> {
    const etudiantId = await this.etudiantDuCompte(user);
    return this.demander(etudiantId, anneeId, user);
  }

  private async demander(
    etudiantId: string,
    anneeId: string,
    user: Appelant,
  ): Promise<DemandeReleveResponseDto> {
    const inscription = await this.prisma.inscription.findUnique({
      where: { etudiantId_anneeId: { etudiantId, anneeId } },
      select: INSCRIPTION_SELECT,
    });
    if (!inscription) throw new NotFoundException('Aucune inscription de cet étudiant pour cette année.');

    const matricule = inscription.etudiant.matriculeUnique;
    if (!matricule) {
      throw new ConflictException(
        "L'étudiant n'a pas de matricule ISSEG : la Scolarité doit l'attribuer avant tout relevé.",
      );
    }
    await this.verifierRegistre();

    const regularite = await this.regularite.checkRegularity(matricule);
    if (!regularite.isRegular) {
      throw new ConflictException(
        "Relevé refusé : l'étudiant n'est pas régulier" +
          (regularite.reason ? ` (${regularite.reason})` : '.'),
      );
    }

    const issue = await this.prisma.$transaction(
      async (tx) => {
        // Verrous : l'inscription sérialise deux demandes simultanées ; les
        // lots de la classe (FOR SHARE) sérialisent la demande avec une
        // correction approuvée (N-06, qui met à jour la ligne du lot).
        await tx.$queryRaw`SELECT "id" FROM "Inscription" WHERE "id" = ${inscription.id} FOR UPDATE`;
        const lots = await tx.$queryRaw<LotVerrouille[]>`
          SELECT l."id", l."coursClasseId", l."session", l."etapeCourante", l."publieLe"
          FROM "LotNotes" l
          JOIN "CoursClasse" cc ON cc."id" = l."coursClasseId"
          WHERE l."anneeId" = ${inscription.anneeId} AND cc."classeId" = ${inscription.classeId}
          FOR SHARE OF l`;

        const resultat = (
          await this.resultats.calculerPourInscriptions(tx, inscription.classeId, inscription.anneeId, [
            inscription.id,
          ])
        ).get(inscription.id);
        if (!resultat) throw new Error(`Résultat non calculé pour l'inscription ${inscription.id}`);
        if (!resultat.complet) {
          const enSuspens = resultat.cours.filter(
            (c) => c.statut === 'EN_ATTENTE' || c.statut === 'INCOMPLET',
          );
          throw new ConflictException(
            "Résultats de l'année incomplets : " +
              enSuspens.map((c) => `${c.codeCours} (${c.raison ?? c.statut})`).join(', ') +
              '.',
          );
        }
        await this.verifierCloture(
          tx,
          inscription,
          lots,
          resultat.dettes.map((d) => d.coursClasseId),
        );

        const { decimalesArrondi } = await this.parametres.parametresDeCalcul(
          tx,
          inscription.classe.filiereId,
          inscription.anneeId,
        );
        const donnees = construireDonneesReleve(inscription, resultat, decimalesArrondi, null);

        const existant = await tx.documentGenere.findFirst({
          where: {
            entity: ENTITE_RELEVE_NOTES,
            entityId: inscription.id,
            modele: MODELE_RELEVE_NOTES,
            revoqueLe: null,
            donnees: { path: ['empreinteResultats'], equals: donnees.empreinteResultats },
          },
          select: DOCUMENT_SELECT,
          orderBy: { demandeLe: 'desc' },
        });
        if (existant) return { documentId: existant.id, nouveau: false, remplace: null };

        const precedent = await tx.documentGenere.findFirst({
          where: {
            entity: ENTITE_RELEVE_NOTES,
            entityId: inscription.id,
            modele: MODELE_RELEVE_NOTES,
            statut: { in: [StatutDocumentGenere.DEMANDE, StatutDocumentGenere.GENERE] },
          },
          select: { numero: true },
          orderBy: { demandeLe: 'desc' },
        });
        const remplace = precedent?.numero ?? null;

        const document = await this.documents.demander(tx, {
          registre: REGISTRE_RELEVE_NOTES,
          modele: MODELE_RELEVE_NOTES,
          entity: ENTITE_RELEVE_NOTES,
          entityId: inscription.id,
          donnees: { ...donnees, remplace } as unknown as Record<string, unknown>,
          demandeurId: user.id,
        });
        // Y compris un relevé en échec : relancé, il éditerait des résultats périmés.
        const perimes = await tx.documentGenere.findMany({
          where: {
            entity: ENTITE_RELEVE_NOTES,
            entityId: inscription.id,
            modele: MODELE_RELEVE_NOTES,
            revoqueLe: null,
            id: { not: document.id },
          },
          select: { id: true },
        });
        for (const { id } of perimes) {
          await this.documents.revoquer(tx, {
            documentId: id,
            motif: `Remplacé par le relevé n° ${document.numero}`,
            acteurId: user.id,
          });
        }
        return { documentId: document.id, nouveau: true, remplace };
      },
      { timeout: DELAI_TRANSACTION_MS, maxWait: 5_000 },
    );

    if (issue.nouveau) {
      this.logger.log(
        `Relevé de notes demandé (inscription ${inscription.id}, document ${issue.documentId})`,
      );
    } else {
      // Aucune écriture : le relevé existant est renvoyé, la lecture est tracée.
      await this.audit.recordConsultation(this.prisma, {
        entity: 'Etudiant',
        entityId: inscription.etudiantId,
        actorId: user.id,
        details: { objet: 'releve-notes', documentId: issue.documentId, anneeId: inscription.anneeId },
      });
    }

    const document = await this.prisma.documentGenere.findUniqueOrThrow({
      where: { id: issue.documentId },
      select: DOCUMENT_SELECT,
    });
    return { ...versReponse(document, inscription), nouveau: issue.nouveau, remplace: issue.remplace };
  }

  // ── Lectures ─────────────────────────────────────────────────────────────

  /** Relevés de l'étudiant connecté, les plus récents d'abord. */
  async mesReleves(query: PaginationDto, user: Appelant): Promise<PaginatedRelevesNotesResponseDto> {
    const etudiantId = await this.etudiantDuCompte(user);
    return this.relevesDe(etudiantId, query, user);
  }

  /** Relevés d'un étudiant (Scolarité). */
  async relevesEtudiant(
    query: ListRelevesEtudiantQueryDto,
    user: Appelant,
  ): Promise<PaginatedRelevesNotesResponseDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { id: query.etudiantId },
      select: { id: true },
    });
    if (!etudiant) throw new NotFoundException(`Étudiant introuvable (id: ${query.etudiantId})`);
    return this.relevesDe(etudiant.id, query, user);
  }

  private async relevesDe(
    etudiantId: string,
    query: PaginationDto,
    user: Appelant,
  ): Promise<PaginatedRelevesNotesResponseDto> {
    const inscriptions = await this.prisma.inscription.findMany({
      where: { etudiantId },
      select: {
        id: true,
        anneeId: true,
        anneeUniversitaire: { select: { libelle: true } },
        classe: { select: { libelle: true } },
      },
    });
    const parId = new Map(inscriptions.map((i) => [i.id, i]));
    const where: Prisma.DocumentGenereWhereInput = {
      entity: ENTITE_RELEVE_NOTES,
      entityId: { in: [...parId.keys()] },
      modele: MODELE_RELEVE_NOTES,
    };
    const [rows, total] = await Promise.all([
      this.prisma.documentGenere.findMany({
        where,
        select: DOCUMENT_SELECT,
        orderBy: [{ demandeLe: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.documentGenere.count({ where }),
    ]);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'Etudiant',
      entityId: etudiantId,
      actorId: user.id,
      details: { objet: 'releves-notes', page: query.page, limit: query.limit, lignes: rows.length },
    });

    return {
      data: rows.map((row) => {
        const inscription = parId.get(row.entityId as string);
        if (!inscription) throw new Error(`Inscription ${row.entityId} absente`);
        return versReponse(row, inscription);
      }),
      meta: metaPagination(total, query.page, query.limit),
    };
  }

  // ── Interne ──────────────────────────────────────────────────────────────

  private async peutLire(utilisateur: Appelant, document: DocumentPourLecture): Promise<boolean> {
    if (document.entity !== ENTITE_RELEVE_NOTES || !document.entityId) return false;
    if (utilisateur.roles.includes(ROLE_DELIVRANCE_RELEVES)) return true;
    if (!utilisateur.roles.includes('ETUDIANT')) return false;
    const inscription = await this.prisma.inscription.findUnique({
      where: { id: document.entityId },
      select: { etudiant: { select: { userId: true } } },
    });
    return inscription?.etudiant.userId === utilisateur.id;
  }

  private async etudiantDuCompte(user: Appelant): Promise<string> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!etudiant) throw new NotFoundException('Aucun dossier étudiant n’est rattaché à votre compte.');
    return etudiant.id;
  }

  private async verifierRegistre(): Promise<void> {
    const registre = await this.prisma.registreNumerotation.findUnique({
      where: { code: REGISTRE_RELEVE_NOTES },
      select: { actif: true },
    });
    if (!registre?.actif) {
      throw new ConflictException(
        `Le registre de numérotation ${REGISTRE_RELEVE_NOTES} n'existe pas ou est inactif : ` +
          "l'administrateur doit le créer ou le réactiver (Administration, Registres) avant toute délivrance de relevé.",
      );
    }
  }

  /**
   * Résultats clôturés pour l'étudiant : période de réclamation terminée pour
   * chaque lot publié, aucune réclamation de l'étudiant à instruire ou fondée
   * non soldée, aucune correction en attente sur ses notes, aucun rattrapage
   * en cours (lot non publié) sur une de ses dettes.
   */
  private async verifierCloture(
    tx: Prisma.TransactionClient,
    inscription: InscriptionRow,
    lots: LotVerrouille[],
    dettes: string[],
  ): Promise<void> {
    const publies = lots.filter((l) => l.etapeCourante === EtapeCircuitNotes.PUBLIE && l.publieLe);
    const maintenant = Date.now();
    const echeances = publies
      .map((l) => echeanceReclamation(l.publieLe as Date, this.configReclamations))
      .filter((echeance) => echeance.getTime() > maintenant)
      .sort((a, b) => b.getTime() - a.getTime());
    if (echeances.length > 0) {
      throw new ConflictException(
        `Résultats non clôturés : la période de réclamation court jusqu'au ${echeances[0].toISOString().slice(0, 10)}.`,
      );
    }

    const rattrapagesEnCours = lots.filter(
      (l) =>
        l.session === SessionNotes.RATTRAPAGE &&
        l.etapeCourante !== EtapeCircuitNotes.PUBLIE &&
        dettes.includes(l.coursClasseId),
    );
    if (rattrapagesEnCours.length > 0) {
      throw new ConflictException(
        'Résultats non clôturés : un rattrapage est en cours de validation sur une matière à rattraper.',
      );
    }

    const lotIds = publies.map((l) => l.id);
    const [reclamations, corrections] = await Promise.all([
      tx.reclamationNotes.count({
        where: {
          etudiantId: inscription.etudiantId,
          lotId: { in: lotIds },
          statut: { in: [StatutReclamationNotes.DEPOSEE, StatutReclamationNotes.FONDEE] },
        },
      }),
      tx.correctionNotes.count({
        where: {
          lotId: { in: lotIds },
          statut: StatutCorrectionNotes.EN_ATTENTE,
          lignes: { some: { noteEtudiant: { inscriptionId: inscription.id } } },
        },
      }),
    ]);
    if (reclamations > 0) {
      throw new ConflictException(
        "Résultats non clôturés : une réclamation de l'étudiant est à instruire ou fondée sans correction.",
      );
    }
    if (corrections > 0) {
      throw new ConflictException(
        'Résultats non clôturés : une correction de ses notes est en attente de décision.',
      );
    }
  }
}

function versReponse(
  document: DocumentRow,
  inscription: { anneeId: string; anneeUniversitaire: { libelle: string }; classe: { libelle: string } },
): ReleveNotesResponseDto {
  return {
    documentId: document.id,
    numero: document.numero,
    statut: document.statut,
    anneeId: inscription.anneeId,
    anneeLibelle: inscription.anneeUniversitaire.libelle,
    classeLibelle: inscription.classe.libelle,
    demandeLe: document.demandeLe,
    genereLe: document.genereLe,
    fichierId: document.fichierId,
    revoqueLe: document.revoqueLe,
  };
}
