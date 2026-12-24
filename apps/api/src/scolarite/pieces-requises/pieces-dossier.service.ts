import {
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, StatutDossier, TypeDossierInscription } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { filtrePiecesApplicables } from './completude';
import {
  ConstaterPieceDto,
  PieceDossierDto,
  PiecesDossierResponseDto,
  RetirerPieceDto,
} from './dto/pieces-requises.dto';
import { PIECE_REQUISE_SELECT } from './pieces-requises.service';

/** Rôles qui constatent les pièces et lisent leurs scans (mêmes rôles que le workflow du dossier). */
export const ROLES_PIECES_DOSSIER = ['SCOLARITE', 'ADMIN'];

/** Les pièces se constatent et se retirent tant que le dossier n'est ni inscrit ni rejeté. */
const STATUTS_MODIFIABLES: StatutDossier[] = [
  StatutDossier.BROUILLON,
  StatutDossier.SOUMIS,
  StatutDossier.EN_TRAITEMENT,
];

const PIECE_DOSSIER_SELECT = {
  id: true,
  pieceRequiseId: true,
  observation: true,
  constateParId: true,
  constateLe: true,
  retireLe: true,
  retireParId: true,
  motifRetrait: true,
  fichier: { select: { id: true, nomOriginal: true, typeMime: true, taille: true, sha256: true } },
} satisfies Prisma.PieceDossierSelect;

interface DossierVerrouille {
  id: string;
  statutDossier: StatutDossier;
  typeDossier: TypeDossierInscription;
  filiereId: string;
}

/**
 * Pièces d'un dossier d'inscription (chantier S-03) : la Scolarité constate
 * chaque pièce requise (scan déposé par la route commune B-04 si la pièce
 * l'exige), la retire avec un motif si elle est erronée, et consulte la
 * liste de contrôle du dossier. La complétude est exigée par le workflow
 * pour SOUMIS et INSCRIT (`piecesObligatoiresManquantes`).
 *
 * Constat et retrait verrouillent la ligne du dossier (`FOR UPDATE`), comme
 * les transitions du workflow : un retrait ne peut pas croiser un contrôle de
 * complétude.
 */
@Injectable()
export class PiecesDossierService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  onModuleInit(): void {
    // Scans des pièces : rôles de la Scolarité, fichier effectivement constaté
    // sur le dossier indiqué (entity/entityId ne prouvent rien seuls).
    this.storage.enregistrerRegleAcces('DossierInscription', async (utilisateur, fichier) => {
      if (!fichier.entityId || !utilisateur.roles.some((r) => ROLES_PIECES_DOSSIER.includes(r))) return false;
      const piece = await this.prisma.pieceDossier.findUnique({
        where: { fichierId: fichier.id },
        select: { dossierId: true },
      });
      return piece?.dossierId === fichier.entityId;
    });
  }

  /** Liste de contrôle : pièces applicables et leur constat en vigueur, puis l'historique. */
  async lister(dossierId: string): Promise<PiecesDossierResponseDto> {
    const dossier = await this.prisma.dossierInscription.findUnique({
      where: { id: dossierId },
      select: { id: true, statutDossier: true, typeDossier: true, classe: { select: { filiereId: true } } },
    });
    if (!dossier) throw new NotFoundException(`Dossier introuvable (id: ${dossierId})`);
    const [requises, constats] = await Promise.all([
      this.prisma.pieceRequise.findMany({
        where: filtrePiecesApplicables({
          typeDossier: dossier.typeDossier,
          filiereId: dossier.classe.filiereId,
        }),
        select: PIECE_REQUISE_SELECT,
        orderBy: [{ ordre: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.pieceDossier.findMany({
        where: { dossierId },
        select: PIECE_DOSSIER_SELECT,
        orderBy: [{ constateLe: 'asc' }, { id: 'asc' }],
      }),
    ]);
    const enVigueur = new Map(constats.filter((c) => c.retireLe === null).map((c) => [c.pieceRequiseId, c]));
    const pieces = requises.map((pieceRequise) => {
      const constat = enVigueur.get(pieceRequise.id);
      return { pieceRequise, constat: constat ? this.versDto(constat) : null };
    });
    const affiches = new Set(pieces.map((p) => p.constat?.id).filter(Boolean));
    return {
      dossierId,
      typeDossier: dossier.typeDossier,
      statutDossier: dossier.statutDossier,
      complet: pieces.every((p) => !p.pieceRequise.obligatoire || p.constat !== null),
      pieces,
      historique: constats.filter((c) => !affiches.has(c.id)).map((c) => this.versDto(c)),
    };
  }

  async constater(
    dossierId: string,
    dto: ConstaterPieceDto,
    user: AuthenticatedUser,
  ): Promise<PieceDossierDto> {
    return this.prisma.$transaction(async (tx) => {
      const dossier = await this.verrouiller(tx, dossierId);
      const requise = await tx.pieceRequise.findUnique({
        where: { id: dto.pieceRequiseId },
        select: { id: true, code: true, typeDossier: true, filiereId: true, actif: true, fichierExige: true },
      });
      if (!requise) throw new NotFoundException('Pièce requise introuvable');
      if (
        !requise.actif ||
        requise.typeDossier !== dossier.typeDossier ||
        (requise.filiereId !== null && requise.filiereId !== dossier.filiereId)
      ) {
        throw new UnprocessableEntityException('Cette pièce n’est pas requise pour ce dossier');
      }
      if (requise.fichierExige && !dto.fichierId) {
        throw new UnprocessableEntityException('Cette pièce exige un scan : joindre le fichier déposé');
      }
      if (dto.fichierId) await this.verifierFichier(tx, dto.fichierId, dossierId, user.id);

      const enVigueur = await tx.pieceDossier.findFirst({
        where: { dossierEnVigueurId: dossierId, pieceEnVigueurId: requise.id },
        select: { id: true },
      });
      if (enVigueur) {
        throw new ConflictException(
          'Pièce déjà constatée sur ce dossier : la retirer avant d’en constater une autre',
        );
      }

      const piece = await tx.pieceDossier.create({
        data: {
          dossierId,
          pieceRequiseId: requise.id,
          fichierId: dto.fichierId ?? null,
          observation: dto.observation ?? null,
          constateParId: user.id,
          dossierEnVigueurId: dossierId,
          pieceEnVigueurId: requise.id,
        },
        select: PIECE_DOSSIER_SELECT,
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'PieceDossier',
        entityId: piece.id,
        actorId: user.id,
        details: {
          dossierId,
          pieceRequiseId: requise.id,
          code: requise.code,
          ...(dto.fichierId ? { fichierId: dto.fichierId } : {}),
        },
      });
      return this.versDto(piece);
    });
  }

  async retirer(
    dossierId: string,
    pieceId: string,
    dto: RetirerPieceDto,
    user: AuthenticatedUser,
  ): Promise<PieceDossierDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.verrouiller(tx, dossierId);
      const { count } = await tx.pieceDossier.updateMany({
        where: { id: pieceId, dossierId, retireLe: null },
        data: {
          retireLe: new Date(),
          retireParId: user.id,
          motifRetrait: dto.motif,
          dossierEnVigueurId: null,
          pieceEnVigueurId: null,
        },
      });
      if (count === 0) {
        const existe = await tx.pieceDossier.findFirst({
          where: { id: pieceId, dossierId },
          select: { id: true },
        });
        if (!existe) throw new NotFoundException('Pièce introuvable sur ce dossier');
        throw new ConflictException('Pièce déjà retirée');
      }
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'PieceDossier',
        entityId: pieceId,
        actorId: user.id,
        details: { dossierId, operation: 'retrait' },
      });
      return this.versDto(
        await tx.pieceDossier.findUniqueOrThrow({ where: { id: pieceId }, select: PIECE_DOSSIER_SELECT }),
      );
    });
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  /** Verrouille la ligne du dossier (sérialise avec les transitions) et vérifie qu'il est modifiable. */
  private async verrouiller(tx: Prisma.TransactionClient, dossierId: string): Promise<DossierVerrouille> {
    const lignes = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "DossierInscription" WHERE "id" = ${dossierId} FOR UPDATE`;
    if (lignes.length === 0) throw new NotFoundException(`Dossier introuvable (id: ${dossierId})`);
    const dossier = await tx.dossierInscription.findUniqueOrThrow({
      where: { id: dossierId },
      select: { id: true, statutDossier: true, typeDossier: true, classe: { select: { filiereId: true } } },
    });
    if (!STATUTS_MODIFIABLES.includes(dossier.statutDossier)) {
      throw new ConflictException(`Dossier ${dossier.statutDossier} : ses pièces ne se modifient plus`);
    }
    return {
      id: dossier.id,
      statutDossier: dossier.statutDossier,
      typeDossier: dossier.typeDossier,
      filiereId: dossier.classe.filiereId,
    };
  }

  /** Le scan doit avoir été déposé par l'appelant pour ce dossier, et n'être rattaché à aucune pièce. */
  private async verifierFichier(
    tx: Prisma.TransactionClient,
    fichierId: string,
    dossierId: string,
    userId: string,
  ): Promise<void> {
    const fichier = await tx.fichierStocke.findUnique({
      where: { id: fichierId },
      select: { deposeParId: true, entity: true, entityId: true, pieceDossier: { select: { id: true } } },
    });
    if (!fichier || fichier.deposeParId !== userId) {
      throw new NotFoundException('Fichier introuvable parmi vos dépôts');
    }
    if (fichier.entity !== 'DossierInscription' || fichier.entityId !== dossierId) {
      throw new UnprocessableEntityException(
        'Le fichier doit être déposé pour ce dossier (entity=DossierInscription, entityId=identifiant du dossier)',
      );
    }
    if (fichier.pieceDossier) throw new ConflictException('Fichier déjà rattaché à une pièce');
  }

  private versDto(
    p: Prisma.PieceDossierGetPayload<{ select: typeof PIECE_DOSSIER_SELECT }>,
  ): PieceDossierDto {
    return p;
  }
}
