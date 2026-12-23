import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, PreuvePaiementParcoursup, StatutDossier } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  AnnulerPreuvePaiementDto,
  ConstatPreuvePaiementResponseDto,
  ConstaterPreuvePaiementDto,
  ListPreuvesPaiementQueryDto,
  PaginatedPreuvesPaiementResponseDto,
  PreuvePaiementResponseDto,
} from './dto/preuves-paiement.dto';

/**
 * États du dossier où la Scolarité peut constater un reçu : pendant la
 * validation physique (`EN_TRAITEMENT`) et, pour régulariser un dossier déjà
 * validé, après l'inscription (`INSCRIT`). Hypothèse de première version.
 */
const ETATS_CONSTAT: readonly StatutDossier[] = [StatutDossier.EN_TRAITEMENT, StatutDossier.INSCRIT];

const ENTITE = 'PreuvePaiementParcoursup';

const OPTIONS_TX = {
  timeout: 10_000,
  maxWait: 5_000,
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
};

/** Date du jour (UTC = heure de Conakry), au format AAAA-MM-JJ. */
function aujourdhui(): string {
  return new Date().toISOString().slice(0, 10);
}

function versDto(p: PreuvePaiementParcoursup): PreuvePaiementResponseDto {
  return {
    id: p.id,
    dossierId: p.dossierId,
    referenceRecu: p.referenceRecu,
    datePaiement: p.datePaiement.toISOString().slice(0, 10),
    montant: p.montant,
    saisieLe: p.saisieLe,
    enVigueur: p.annuleeLe === null,
    annuleeLe: p.annuleeLe,
    motifAnnulation: p.motifAnnulation,
  };
}

/**
 * Preuves de paiement Parcoursup (chantier S-01b).
 *
 * Les frais d'inscription et de réinscription sont payés exclusivement sur
 * parcoursupguinee.org ; l'ISSEG n'encaisse rien. La Scolarité constate le
 * reçu sur le dossier d'inscription lors de la validation physique. Une
 * preuve n'est jamais modifiée ni supprimée : une erreur se corrige par une
 * annulation motivée, suivie d'une nouvelle saisie.
 *
 * Unicité garantie par la base (index uniques sur les colonnes « en
 * vigueur », voir le schéma) : une référence n'est en vigueur que sur un
 * seul dossier, un dossier n'a qu'une preuve en vigueur. Chaque opération
 * verrouille le dossier (`FOR UPDATE`) : constat, annulation et passage à
 * `INSCRIT` d'un même dossier sont sérialisés.
 */
@Injectable()
export class PreuvesPaiementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Constate un reçu. Idempotent : le même reçu (même référence, même date,
   * même montant) déjà en vigueur sur ce dossier est renvoyé tel quel
   * (`nouveau: false`), sans écriture.
   */
  async constater(
    dossierId: string,
    dto: ConstaterPreuvePaiementDto,
    actorId: string,
  ): Promise<ConstatPreuvePaiementResponseDto> {
    if (dto.datePaiement > aujourdhui()) {
      throw new UnprocessableEntityException('La date de paiement ne peut pas être postérieure à ce jour');
    }
    const montant = dto.montant ?? null;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const dossier = await this.verrouillerDossier(tx, dossierId);

        const memeReference = await tx.preuvePaiementParcoursup.findUnique({
          where: { referenceEnVigueur: dto.referenceRecu },
        });
        if (memeReference) {
          const identique =
            memeReference.dossierId === dossierId &&
            memeReference.datePaiement.toISOString().slice(0, 10) === dto.datePaiement &&
            memeReference.montant === montant;
          if (identique) return { ...versDto(memeReference), nouveau: false };
          throw new ConflictException(
            memeReference.dossierId === dossierId
              ? 'Ce reçu est déjà constaté sur ce dossier avec une autre date ou un autre montant : annuler la preuve puis la ressaisir'
              : 'Ce reçu est déjà constaté sur un autre dossier',
          );
        }

        const enVigueur = await tx.preuvePaiementParcoursup.findUnique({
          where: { dossierEnVigueurId: dossierId },
          select: { id: true },
        });
        if (enVigueur) {
          throw new ConflictException(
            'Ce dossier porte déjà une preuve de paiement en vigueur : l’annuler avant d’en saisir une autre',
          );
        }

        if (!ETATS_CONSTAT.includes(dossier.statutDossier)) {
          throw new UnprocessableEntityException(
            `Preuve de paiement non recevable sur un dossier ${dossier.statutDossier} (attendu : EN_TRAITEMENT ou INSCRIT)`,
          );
        }

        const preuve = await tx.preuvePaiementParcoursup.create({
          data: {
            dossierId,
            referenceRecu: dto.referenceRecu,
            datePaiement: new Date(`${dto.datePaiement}T00:00:00Z`),
            montant,
            saisieParId: actorId,
            referenceEnVigueur: dto.referenceRecu,
            dossierEnVigueurId: dossierId,
          },
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: ENTITE,
          entityId: preuve.id,
          actorId,
          details: {
            dossierId,
            referenceRecu: preuve.referenceRecu,
            datePaiement: dto.datePaiement,
            montant,
          },
        });
        return { ...versDto(preuve), nouveau: true };
      }, OPTIONS_TX);
    } catch (erreur) {
      // Même reçu constaté au même instant sur un autre dossier : l'index
      // unique tranche, le perdant reçoit un conflit.
      if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
        throw new ConflictException('Ce reçu vient d’être constaté sur un autre dossier');
      }
      throw erreur;
    }
  }

  /** Annule une preuve en vigueur du dossier, avec motif. */
  async annuler(
    dossierId: string,
    preuveId: string,
    dto: AnnulerPreuvePaiementDto,
    actorId: string,
  ): Promise<PreuvePaiementResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.verrouillerDossier(tx, dossierId);

      const preuve = await tx.preuvePaiementParcoursup.findFirst({ where: { id: preuveId, dossierId } });
      if (!preuve) throw new NotFoundException('Preuve de paiement introuvable sur ce dossier');
      if (preuve.annuleeLe !== null) throw new ConflictException('Cette preuve de paiement est déjà annulée');

      const annulee = await tx.preuvePaiementParcoursup.update({
        where: { id: preuveId },
        data: {
          annuleeLe: new Date(),
          annuleeParId: actorId,
          motifAnnulation: dto.motif,
          referenceEnVigueur: null,
          dossierEnVigueurId: null,
        },
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE,
        entityId: preuveId,
        actorId,
        details: { dossierId, annulation: true, motif: dto.motif },
      });
      return versDto(annulee);
    }, OPTIONS_TX);
  }

  /** Preuves d'un dossier, en vigueur et annulées, les plus récentes d'abord. */
  async lister(
    dossierId: string,
    query: ListPreuvesPaiementQueryDto,
    actorId: string,
  ): Promise<PaginatedPreuvesPaiementResponseDto> {
    const dossier = await this.prisma.dossierInscription.findUnique({
      where: { id: dossierId },
      select: { id: true },
    });
    if (!dossier) throw new NotFoundException('Dossier introuvable');

    const { page, limit } = query;
    const [preuves, total] = await Promise.all([
      this.prisma.preuvePaiementParcoursup.findMany({
        where: { dossierId },
        orderBy: [{ saisieLe: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.preuvePaiementParcoursup.count({ where: { dossierId } }),
    ]);

    // Donnée financière du dossier étudiant : consultation journalisée (REGLES § 5.3).
    await this.audit.recordConsultation(this.prisma, {
      entity: 'DossierInscription',
      entityId: dossierId,
      actorId,
      details: { objet: 'preuves-paiement' },
    });

    return {
      data: preuves.map(versDto),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  private async verrouillerDossier(
    tx: Prisma.TransactionClient,
    dossierId: string,
  ): Promise<{ statutDossier: StatutDossier }> {
    const lignes = await tx.$queryRaw<Array<{ statutDossier: StatutDossier }>>`
      SELECT "statutDossier" FROM "DossierInscription" WHERE id = ${dossierId} FOR UPDATE`;
    if (lignes.length === 0) throw new NotFoundException('Dossier introuvable');
    return lignes[0];
  }
}
