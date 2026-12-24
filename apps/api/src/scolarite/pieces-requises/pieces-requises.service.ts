import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  CreerPieceRequiseDto,
  ListPiecesRequisesQueryDto,
  ModifierPieceRequiseDto,
  PaginatedPiecesRequisesResponseDto,
  PieceRequiseResponseDto,
} from './dto/pieces-requises.dto';

export const PIECE_REQUISE_SELECT = {
  id: true,
  typeDossier: true,
  code: true,
  libelle: true,
  description: true,
  obligatoire: true,
  fichierExige: true,
  nombreExemplaires: true,
  filiereId: true,
  ordre: true,
  actif: true,
  source: true,
} satisfies Prisma.PieceRequiseSelect;

/**
 * Référentiel des pièces requises par type de dossier (chantier S-03),
 * tenu par la Scolarité. Initialisé par le seed avec les notes n° 24/017
 * (inscription en L1) et n° 24/016 (réinscription). Aucune suppression : une
 * pièce qui n'est plus exigée est désactivée, les constats passés restent.
 */
@Injectable()
export class PiecesRequisesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async lister(query: ListPiecesRequisesQueryDto): Promise<PaginatedPiecesRequisesResponseDto> {
    const where: Prisma.PieceRequiseWhereInput = {
      ...(query.typeDossier ? { typeDossier: query.typeDossier } : {}),
      ...(query.actif !== undefined ? { actif: query.actif } : {}),
    };
    const { page, limit } = query;
    const [data, total] = await Promise.all([
      this.prisma.pieceRequise.findMany({
        where,
        select: PIECE_REQUISE_SELECT,
        orderBy: [{ typeDossier: 'asc' }, { ordre: 'asc' }, { code: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.pieceRequise.count({ where }),
    ]);
    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async creer(dto: CreerPieceRequiseDto, actorId: string): Promise<PieceRequiseResponseDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (dto.filiereId) {
          const filiere = await tx.filiere.findUnique({ where: { id: dto.filiereId }, select: { id: true } });
          if (!filiere) throw new NotFoundException('Filière introuvable');
        }
        const piece = await tx.pieceRequise.create({
          data: {
            typeDossier: dto.typeDossier,
            code: dto.code,
            libelle: dto.libelle,
            description: dto.description ?? null,
            obligatoire: dto.obligatoire ?? true,
            fichierExige: dto.fichierExige ?? false,
            nombreExemplaires: dto.nombreExemplaires ?? 1,
            filiereId: dto.filiereId ?? null,
            ordre: dto.ordre ?? 0,
            source: dto.source ?? null,
          },
          select: PIECE_REQUISE_SELECT,
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'PieceRequise',
          entityId: piece.id,
          actorId,
          details: { typeDossier: piece.typeDossier, code: piece.code, filiereId: piece.filiereId },
        });
        return piece;
      });
    } catch (erreur) {
      if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
        throw new ConflictException('Une pièce porte déjà ce code pour ce type de dossier');
      }
      throw erreur;
    }
  }

  async modifier(
    id: string,
    dto: ModifierPieceRequiseDto,
    actorId: string,
  ): Promise<PieceRequiseResponseDto> {
    const champs = Object.keys(dto).filter((cle) => dto[cle as keyof ModifierPieceRequiseDto] !== undefined);
    return this.prisma.$transaction(async (tx) => {
      const existante = await tx.pieceRequise.findUnique({ where: { id }, select: { id: true } });
      if (!existante) throw new NotFoundException('Pièce requise introuvable');
      const piece = await tx.pieceRequise.update({ where: { id }, data: dto, select: PIECE_REQUISE_SELECT });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'PieceRequise',
        entityId: id,
        actorId,
        details: { champs, ...(dto.actif !== undefined ? { actif: dto.actif } : {}) },
      });
      return piece;
    });
  }
}
