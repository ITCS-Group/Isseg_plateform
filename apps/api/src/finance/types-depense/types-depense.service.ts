import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { CONFIG_ENGAGEMENTS, type ConfigEngagements } from '../engagements/engagements.config';
import {
  CreerPieceExigeeDto,
  CreerTypeDepenseDto,
  ListTypesDepenseQueryDto,
  ModifierPieceExigeeDto,
  ModifierTypeDepenseDto,
  PaginatedTypesDepenseResponseDto,
  PieceExigeeResponseDto,
  TypeDepenseResponseDto,
} from './dto/types-depense.dto';

export const PIECE_EXIGEE_SELECT = {
  id: true,
  typeDepenseId: true,
  code: true,
  libelle: true,
  description: true,
  obligatoire: true,
  ordre: true,
  actif: true,
} satisfies Prisma.PieceExigeeDepenseSelect;

const TYPE_SELECT = {
  id: true,
  code: true,
  libelle: true,
  description: true,
  ordre: true,
  actif: true,
  piecesExigees: {
    select: PIECE_EXIGEE_SELECT,
    orderBy: [{ ordre: 'asc' }, { code: 'asc' }],
  },
} satisfies Prisma.TypeDepenseSelect;

const MESSAGE_TYPE_INTROUVABLE = 'Type de dépense introuvable';

/**
 * Référentiel des types de dépense et des pièces exigées (chantier F-03).
 *
 * Vide à l'installation : il se remplit avec le document de référence du
 * contrôle financier, que le projet n'a pas encore reçu. Aucune valeur n'est
 * semée ni présentée comme une règle de l'ISSEG. Aucune suppression : un type
 * ou une pièce qui ne sert plus est désactivé, les dossiers passés gardent
 * leurs rattachements. Codes immuables.
 */
@Injectable()
export class TypesDepenseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(CONFIG_ENGAGEMENTS) private readonly config: ConfigEngagements,
  ) {}

  rolesGestion(): readonly string[] {
    return this.config.rolesTypesGestion;
  }

  /** Lecture : gestionnaires du référentiel et tous les acteurs de la chaîne de dépense. */
  rolesLecture(): readonly string[] {
    const c = this.config;
    return [
      ...new Set([
        ...c.rolesTypesGestion,
        ...c.rolesConstitution,
        ...c.rolesControle,
        ...c.rolesSignature,
        ...c.rolesPriseEnCharge,
      ]),
    ];
  }

  async lister(query: ListTypesDepenseQueryDto): Promise<PaginatedTypesDepenseResponseDto> {
    const where: Prisma.TypeDepenseWhereInput = {
      ...(query.actif !== undefined ? { actif: query.actif } : {}),
      ...(query.q
        ? {
            OR: [
              { code: { contains: query.q, mode: 'insensitive' } },
              { libelle: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const { page, limit } = query;
    const [data, total] = await Promise.all([
      this.prisma.typeDepense.findMany({
        where,
        select: TYPE_SELECT,
        orderBy: [{ ordre: 'asc' }, { code: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.typeDepense.count({ where }),
    ]);
    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async detail(id: string): Promise<TypeDepenseResponseDto> {
    const type = await this.prisma.typeDepense.findUnique({ where: { id }, select: TYPE_SELECT });
    if (!type) throw new NotFoundException(MESSAGE_TYPE_INTROUVABLE);
    return type;
  }

  async creer(dto: CreerTypeDepenseDto, actorId: string): Promise<TypeDepenseResponseDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const type = await tx.typeDepense.create({
          data: {
            code: dto.code,
            libelle: dto.libelle,
            description: dto.description ?? null,
            ordre: dto.ordre ?? 0,
          },
          select: TYPE_SELECT,
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'TypeDepense',
          entityId: type.id,
          actorId,
          details: { code: type.code },
        });
        return type;
      });
    } catch (erreur) {
      if (this.estDoublon(erreur)) throw new ConflictException('Un type de dépense porte déjà ce code');
      throw erreur;
    }
  }

  async modifier(id: string, dto: ModifierTypeDepenseDto, actorId: string): Promise<TypeDepenseResponseDto> {
    const champs = this.champsFournis(dto);
    return this.prisma.$transaction(async (tx) => {
      const existant = await tx.typeDepense.findUnique({ where: { id }, select: { id: true } });
      if (!existant) throw new NotFoundException(MESSAGE_TYPE_INTROUVABLE);
      const type = await tx.typeDepense.update({ where: { id }, data: dto, select: TYPE_SELECT });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'TypeDepense',
        entityId: id,
        actorId,
        details: { champs, ...(dto.actif !== undefined ? { actif: dto.actif } : {}) },
      });
      return type;
    });
  }

  async ajouterPiece(
    typeId: string,
    dto: CreerPieceExigeeDto,
    actorId: string,
  ): Promise<PieceExigeeResponseDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const type = await tx.typeDepense.findUnique({ where: { id: typeId }, select: { id: true } });
        if (!type) throw new NotFoundException(MESSAGE_TYPE_INTROUVABLE);
        const piece = await tx.pieceExigeeDepense.create({
          data: {
            typeDepenseId: typeId,
            code: dto.code,
            libelle: dto.libelle,
            description: dto.description ?? null,
            obligatoire: dto.obligatoire ?? true,
            ordre: dto.ordre ?? 0,
          },
          select: PIECE_EXIGEE_SELECT,
        });
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'TypeDepense',
          entityId: typeId,
          actorId,
          details: {
            operation: 'piece-ajoutee',
            pieceId: piece.id,
            code: piece.code,
            obligatoire: piece.obligatoire,
          },
        });
        return piece;
      });
    } catch (erreur) {
      if (this.estDoublon(erreur)) {
        throw new ConflictException('Une pièce de ce type de dépense porte déjà ce code');
      }
      throw erreur;
    }
  }

  async modifierPiece(
    typeId: string,
    pieceId: string,
    dto: ModifierPieceExigeeDto,
    actorId: string,
  ): Promise<PieceExigeeResponseDto> {
    const champs = this.champsFournis(dto);
    return this.prisma.$transaction(async (tx) => {
      const existante = await tx.pieceExigeeDepense.findUnique({
        where: { id: pieceId },
        select: { typeDepenseId: true },
      });
      if (!existante || existante.typeDepenseId !== typeId) {
        throw new NotFoundException('Pièce exigée introuvable pour ce type de dépense');
      }
      const piece = await tx.pieceExigeeDepense.update({
        where: { id: pieceId },
        data: dto,
        select: PIECE_EXIGEE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'TypeDepense',
        entityId: typeId,
        actorId,
        details: { operation: 'piece-modifiee', pieceId, champs },
      });
      return piece;
    });
  }

  private champsFournis(dto: object): string[] {
    const champs = Object.entries(dto)
      .filter(([, valeur]) => valeur !== undefined)
      .map(([cle]) => cle);
    if (champs.length === 0) throw new BadRequestException('Aucun champ à modifier');
    return champs;
  }

  private estDoublon(erreur: unknown): boolean {
    return erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002';
  }
}
