import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import type { PaginationMetaDto } from '../common/dto/pagination.dto';
import { PrismaService } from '../database/prisma/prisma.service';
import { CreateMessageDto } from './dto/create-message.dto';
import { ListMessageQueryDto } from './dto/list-message-query.dto';
import { MessageResponseDto, PaginatedMessageResponseDto } from './dto/message.response.dto';
import { CONFIG_MESSAGERIE, type ConfigMessagerie } from './messagerie.config';

const UNE_HEURE_MS = 3_600_000;

const MESSAGE_SELECT = {
  id: true,
  expediteurId: true,
  contenu: true,
  date: true,
  createdAt: true,
  expediteur: { select: { nom: true, prenom: true } },
  destinataires: { select: { id: true, nom: true, prenom: true } },
} satisfies Prisma.MessageInterneSelect;

type MessageRow = Prisma.MessageInterneGetPayload<{ select: typeof MESSAGE_SELECT }>;

@Injectable()
export class MessageService {
  private readonly logger = new Logger(MessageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(CONFIG_MESSAGERIE) private readonly limites: ConfigMessagerie,
  ) {}

  /**
   * Envoie un message à des comptes actifs. Le quota horaire, le message et sa
   * trace d'audit sont traités dans une même transaction : le compte de
   * l'expéditeur y est verrouillé, pour que des envois simultanés ne
   * contournent pas le quota.
   */
  async create(dto: CreateMessageDto, expediteurId: string): Promise<MessageResponseDto> {
    const destinataireIds = [...new Set(dto.destinataireIds)];
    const { destinatairesMax, contenuMax } = this.limites;
    if (destinataireIds.length > destinatairesMax) {
      throw new BadRequestException(
        `Un message ne peut pas avoir plus de ${destinatairesMax} destinataires.`,
      );
    }
    if (dto.contenu.length > contenuMax) {
      throw new BadRequestException(`Un message ne peut pas dépasser ${contenuMax} caractères.`);
    }

    const created = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Utilisateur" WHERE "id" = ${expediteurId} FOR NO KEY UPDATE`;
        await this.verifierQuotaHoraire(tx, expediteurId, destinataireIds.length);

        // Un compte désactivé ne peut plus lire ses messages.
        const joignables = await tx.utilisateur.count({
          where: { id: { in: destinataireIds }, estActif: true },
        });
        if (joignables !== destinataireIds.length) {
          throw new NotFoundException('Un ou plusieurs destinataires sont introuvables.');
        }

        const message = await tx.messageInterne.create({
          data: {
            expediteurId,
            contenu: dto.contenu,
            destinataires: { connect: destinataireIds.map((id) => ({ id })) },
          },
          select: MESSAGE_SELECT,
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'MessageInterne',
          entityId: message.id,
          actorId: expediteurId,
          details: { destinataires: destinataireIds.length, longueur: dto.contenu.length },
        });
        return message;
      },
      { maxWait: 5_000 },
    );

    this.logger.log(`Message créé (id: ${created.id}, expediteurId: ${expediteurId})`);
    return this.toDto(created);
  }

  private async verifierQuotaHoraire(
    tx: Prisma.TransactionClient,
    expediteurId: string,
    ajout: number,
  ): Promise<void> {
    const recents = await tx.messageInterne.findMany({
      where: { expediteurId, createdAt: { gt: new Date(Date.now() - UNE_HEURE_MS) } },
      select: { _count: { select: { destinataires: true } } },
    });
    const atteints = recents.reduce((total, m) => total + m._count.destinataires, 0);
    if (atteints + ajout > this.limites.destinatairesParHeure) {
      throw new HttpException(
        `Vous ne pouvez pas écrire à plus de ${this.limites.destinatairesParHeure} destinataires ` +
          'par heure. Réessayez plus tard.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  findRecus(query: ListMessageQueryDto, utilisateurId: string): Promise<PaginatedMessageResponseDto> {
    return this.findPaginated(query, { destinataires: { some: { id: utilisateurId } } });
  }

  findEnvoyes(query: ListMessageQueryDto, utilisateurId: string): Promise<PaginatedMessageResponseDto> {
    return this.findPaginated(query, { expediteurId: utilisateurId });
  }

  private async findPaginated(
    query: ListMessageQueryDto,
    where: Prisma.MessageInterneWhereInput,
  ): Promise<PaginatedMessageResponseDto> {
    const [rows, total] = await Promise.all([
      this.prisma.messageInterne.findMany({
        where,
        select: MESSAGE_SELECT,
        orderBy: { date: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.messageInterne.count({ where }),
    ]);

    const meta: PaginationMetaDto = {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
    return { data: rows.map(this.toDto), meta };
  }

  async findOne(id: string, utilisateurId: string): Promise<MessageResponseDto> {
    const row = await this.prisma.messageInterne.findUnique({ where: { id }, select: MESSAGE_SELECT });
    if (!row) {
      throw new NotFoundException(`Message introuvable (id: ${id})`);
    }

    const estExpediteur = row.expediteurId === utilisateurId;
    const estDestinataire = row.destinataires.some((d) => d.id === utilisateurId);
    if (!estExpediteur && !estDestinataire) {
      throw new ForbiddenException("Vous n'avez pas accès à ce message.");
    }

    return this.toDto(row);
  }

  private toDto(row: MessageRow): MessageResponseDto {
    return {
      id: row.id,
      expediteurId: row.expediteurId,
      expediteurNom: row.expediteur.nom,
      expediteurPrenom: row.expediteur.prenom,
      destinataires: row.destinataires,
      contenu: row.contenu,
      date: row.date,
      createdAt: row.createdAt,
    };
  }
}
