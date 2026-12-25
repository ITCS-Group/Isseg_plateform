import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, StatutDossier, TypeDossierInscription } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { CreateDossierInscriptionDto } from './dto/create-dossier-inscription.dto';
import { DossierInscriptionCreatedResponseDto } from './dto/dossier-inscription-created.response.dto';

const DOSSIER_CREATED_SELECT = {
  id: true,
  etudiantId: true,
  anneeId: true,
  classeId: true,
  documentsFournis: true,
  typeDossier: true,
  statutDossier: true,
  version: true,
  createdAt: true,
} satisfies Prisma.DossierInscriptionSelect;

/**
 * Création d'un dossier d'inscription (P0-05), à l'état BROUILLON.
 *
 * Volontairement séparée de `RegistrationWorkflowService`, qui ne porte que
 * les transitions d'un dossier existant. La création n'est pas une transition
 * de la machine à états : elle produit l'état initial.
 *
 * Écrit dans UNE transaction : le dossier, son entrée d'historique initiale
 * (`RegistrationHistory` avec `fromStatus = null`, colonne prévue pour cela) et
 * l'audit. Aucun `OutboxEvent` : aucun consommateur n'attend la création d'un
 * brouillon, les événements du workflow commencent à la soumission.
 */
@Injectable()
export class DossierInscriptionCreationService {
  private readonly logger = new Logger(DossierInscriptionCreationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(
    dto: CreateDossierInscriptionDto,
    actorId: string,
  ): Promise<DossierInscriptionCreatedResponseDto> {
    try {
      const dossier = await this.prisma.$transaction((tx) =>
        this.creerDansTransaction(tx, dto, actorId),
      );

      this.logger.log(`Dossier d'inscription créé : ${dossier.id} (BROUILLON) par ${actorId}`);
      return dossier;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw this.conflitDossierExistant();
      }
      throw error;
    }
  }

  /**
   * Crée le dossier BROUILLON dans la transaction de l'appelant : contrôles,
   * historique initial et audit compris. Utilisée aussi par l'import Parcoursup
   * (S-02), qui crée l'étudiant et son dossier ensemble.
   */
  async creerDansTransaction(
    tx: Prisma.TransactionClient,
    dto: CreateDossierInscriptionDto,
    actorId: string,
  ): Promise<DossierInscriptionCreatedResponseDto> {
    const documentsFournis = dto.documentsFournis ?? [];

    // 404 sur la première référence absente, dans l'ordre de la requête.
    const [etudiant, annee, classe] = await Promise.all([
      tx.etudiant.findUnique({
        where: { id: dto.etudiantId },
        select: { id: true, matriculeUnique: true },
      }),
      tx.anneeUniversitaire.findUnique({ where: { id: dto.anneeId }, select: { id: true } }),
      tx.classe.findUnique({ where: { id: dto.classeId }, select: { id: true } }),
    ]);
    if (!etudiant) throw new NotFoundException(`Étudiant introuvable (id: ${dto.etudiantId})`);
    if (!annee) {
      throw new NotFoundException(`Année universitaire introuvable (id: ${dto.anneeId})`);
    }
    if (!classe) throw new NotFoundException(`Classe introuvable (id: ${dto.classeId})`);

    // Un seul dossier par étudiant et par année (contrainte @@unique). Le
    // contrôle donne un message précis ; la contrainte reste la garantie
    // en cas de requêtes simultanées (P2002, traduit plus bas).
    const existant = await tx.dossierInscription.findUnique({
      where: { etudiantId_anneeId: { etudiantId: dto.etudiantId, anneeId: dto.anneeId } },
      select: { id: true },
    });
    if (existant) throw this.conflitDossierExistant(existant.id);

    const cree = await tx.dossierInscription.create({
      data: {
        etudiantId: dto.etudiantId,
        anneeId: dto.anneeId,
        classeId: dto.classeId,
        documentsFournis,
        // Défaut (S-03) : un étudiant déjà matriculé se réinscrit.
        typeDossier:
          dto.typeDossier ??
          (etudiant.matriculeUnique ? TypeDossierInscription.REINSCRIPTION : TypeDossierInscription.INSCRIPTION),
        statutDossier: StatutDossier.BROUILLON,
      },
      select: DOSSIER_CREATED_SELECT,
    });

    // Entrée initiale de l'historique : (aucun état) → BROUILLON.
    await tx.registrationHistory.create({
      data: {
        dossierId: cree.id,
        fromStatus: null,
        toStatus: StatutDossier.BROUILLON,
        changedBy: actorId,
        changedAt: cree.createdAt,
        comment: null,
      },
    });

    // Identifiants techniques et nombre de pièces seulement : aucune
    // donnée personnelle de l'étudiant.
    await this.audit.record(tx, {
      action: 'CREATE',
      entity: 'DossierInscription',
      entityId: cree.id,
      actorId,
      details: {
        etudiantId: cree.etudiantId,
        anneeId: cree.anneeId,
        classeId: cree.classeId,
        typeDossier: cree.typeDossier,
        statutDossier: cree.statutDossier,
        nombreDocumentsFournis: cree.documentsFournis.length,
      },
    });

    return cree;
  }

  private conflitDossierExistant(dossierId?: string): ConflictException {
    return new ConflictException(
      "Un dossier d'inscription existe déjà pour cet étudiant et cette année universitaire" +
        (dossierId ? ` (id: ${dossierId})` : ''),
    );
  }
}
