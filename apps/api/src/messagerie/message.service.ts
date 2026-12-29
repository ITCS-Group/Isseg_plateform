import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { CategorieNotification, Prisma } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import type { PaginationMetaDto } from '../common/dto/pagination.dto';
import { PrismaService } from '../database/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import { CreateMessageDto } from './dto/create-message.dto';
import type { PaginatedDestinatairesDto, RechercheDestinatairesQueryDto } from './dto/destinataires.dto';
import type { CompteMessagesDto } from './dto/lecture-message.dto';
import { ListMessageQueryDto } from './dto/list-message-query.dto';
import {
  MessageDetailResponseDto,
  MessageResponseDto,
  PaginatedFilResponseDto,
  PaginatedMessageResponseDto,
} from './dto/message.response.dto';
import { CONFIG_MESSAGERIE, type ConfigMessagerie } from './messagerie.config';

const UNE_HEURE_MS = 3_600_000;

const MESSAGE_SELECT = {
  id: true,
  expediteurId: true,
  contenu: true,
  date: true,
  createdAt: true,
  reponseAId: true,
  filId: true,
  expediteur: { select: { nom: true, prenom: true } },
  destinataires: { select: { id: true, nom: true, prenom: true } },
  _count: { select: { pieces: true, lectures: true } },
} satisfies Prisma.MessageInterneSelect;

/** Champs d'une liste ; `lectures` y est limité à l'appelant. */
const messageSelect = (utilisateurId: string) =>
  ({
    ...MESSAGE_SELECT,
    lectures: { where: { utilisateurId }, select: { utilisateurId: true, luLe: true } },
  }) satisfies Prisma.MessageInterneSelect;

const MESSAGE_DETAIL_SELECT = {
  ...MESSAGE_SELECT,
  pieces: {
    select: { fichier: { select: { id: true, nomOriginal: true, typeMime: true, taille: true } } },
    orderBy: [{ fichier: { nomOriginal: 'asc' } }, { id: 'asc' }],
  },
  lectures: { select: { utilisateurId: true, luLe: true }, orderBy: { luLe: 'asc' } },
} satisfies Prisma.MessageInterneSelect;

type MessageRow = Prisma.MessageInterneGetPayload<{ select: ReturnType<typeof messageSelect> }>;
type MessageDetailRow = Prisma.MessageInterneGetPayload<{ select: typeof MESSAGE_DETAIL_SELECT }>;

/** Messages que ce compte peut lire : envoyés ou reçus par lui. */
const lisiblesPar = (utilisateurId: string): Prisma.MessageInterneWhereInput => ({
  OR: [{ expediteurId: utilisateurId }, { destinataires: { some: { id: utilisateurId } } }],
});

/** Messages reçus par ce compte et pas encore ouverts. */
const nonLusPar = (utilisateurId: string): Prisma.MessageInterneWhereInput => ({
  destinataires: { some: { id: utilisateurId } },
  lectures: { none: { utilisateurId } },
});

/** Forme de comparaison d'un texte cherché : minuscules, sans accents. */
const sansAccents = (texte: string): string =>
  texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

@Injectable()
export class MessageService implements OnModuleInit {
  private readonly logger = new Logger(MessageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG_MESSAGERIE) private readonly limites: ConfigMessagerie,
    private readonly storage: StorageService,
  ) {}

  /** Une pièce jointe se lit par les destinataires du message (et son déposant, l'expéditeur). */
  onModuleInit(): void {
    this.storage.enregistrerRegleAcces('MessageInterne', async (utilisateur, fichier) => {
      const recue = await this.prisma.pieceMessage.count({
        where: {
          fichierId: fichier.id,
          message: { destinataires: { some: { id: utilisateur.id } } },
        },
      });
      return recue > 0;
    });
  }

  /**
   * Envoie un message à des comptes actifs. Le quota horaire, le message et sa
   * trace d'audit sont traités dans une même transaction : le compte de
   * l'expéditeur y est verrouillé, pour que des envois simultanés ne
   * contournent pas le quota.
   */
  async create(dto: CreateMessageDto, expediteurId: string): Promise<MessageResponseDto> {
    const destinataireIds = [...new Set(dto.destinataireIds)];
    const fichierIds = [...new Set(dto.fichierIds ?? [])];
    const { destinatairesMax, contenuMax, piecesMax } = this.limites;
    if (destinataireIds.length > destinatairesMax) {
      throw new BadRequestException(
        `Un message ne peut pas avoir plus de ${destinatairesMax} destinataires.`,
      );
    }
    if (dto.contenu.length > contenuMax) {
      throw new BadRequestException(`Un message ne peut pas dépasser ${contenuMax} caractères.`);
    }
    if (fichierIds.length > piecesMax) {
      throw new BadRequestException(`Un message ne peut pas avoir plus de ${piecesMax} pièces jointes.`);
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

        const reponse = dto.reponseAId ? await this.lierAuFil(tx, dto.reponseAId, expediteurId) : {};
        const messageId = randomUUID();
        await this.reserverFichiers(tx, fichierIds, expediteurId, messageId);
        const message = await tx.messageInterne.create({
          data: {
            id: messageId,
            expediteurId,
            contenu: dto.contenu,
            ...reponse,
            destinataires: { connect: destinataireIds.map((id) => ({ id })) },
            pieces: { create: fichierIds.map((fichierId) => ({ fichierId })) },
          },
          select: messageSelect(expediteurId),
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'MessageInterne',
          entityId: message.id,
          actorId: expediteurId,
          details: {
            destinataires: destinataireIds.length,
            longueur: dto.contenu.length,
            pieces: fichierIds,
            ...(dto.reponseAId ? { reponseAId: dto.reponseAId } : {}),
          },
        });
        // Sans le contenu : la notification n'en garde pas une copie.
        await this.notifications.notifier(
          tx,
          {
            destinataireIds: destinataireIds.filter((id) => id !== expediteurId),
            categorie: CategorieNotification.SYSTEME,
            titre: 'Nouveau message',
            message: `${message.expediteur.prenom} ${message.expediteur.nom} vous a écrit.`,
            lien: `/messages/${message.id}`,
            entity: 'MessageInterne',
            entityId: message.id,
          },
          expediteurId,
        );
        return message;
      },
      { maxWait: 5_000 },
    );

    this.logger.log(`Message créé (id: ${created.id}, expediteurId: ${expediteurId})`);
    return this.toDto(created, expediteurId);
  }

  /** On ne répond qu'à un message envoyé ou reçu : celui d'autrui est refusé comme absent. */
  private async lierAuFil(
    tx: Prisma.TransactionClient,
    reponseAId: string,
    expediteurId: string,
  ): Promise<{ reponseAId: string; filId: string }> {
    const parent = await tx.messageInterne.findFirst({
      where: { id: reponseAId, ...lisiblesPar(expediteurId) },
      select: { id: true, filId: true },
    });
    if (!parent) {
      throw new NotFoundException('Le message auquel vous répondez est introuvable.');
    }
    return { reponseAId: parent.id, filId: parent.filId ?? parent.id };
  }

  /**
   * Rattache au message des fichiers déposés par l'expéditeur et encore libres.
   * La condition porte sur l'écriture : un même fichier ne part pas dans deux
   * envois simultanés, et le fichier d'autrui ou d'un autre dossier est refusé
   * comme un fichier absent.
   */
  private async reserverFichiers(
    tx: Prisma.TransactionClient,
    fichierIds: string[],
    expediteurId: string,
    messageId: string,
  ): Promise<void> {
    if (fichierIds.length === 0) return;
    const { count } = await tx.fichierStocke.updateMany({
      where: { id: { in: fichierIds }, deposeParId: expediteurId, entity: null },
      data: { entity: 'MessageInterne', entityId: messageId },
    });
    if (count !== fichierIds.length) {
      throw new NotFoundException(
        'Une ou plusieurs pièces sont introuvables parmi vos dépôts, ou déjà jointes.',
      );
    }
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

  /**
   * Personnel en activité dont le compte est actif, cherché par son nom, son
   * poste ou son département (on connaît parfois la fonction, pas la personne),
   * avec ou sans accents.
   * Réservé au personnel : la liste des agents n'est pas ouverte aux étudiants
   * ni aux parents (hypothèse de première version).
   */
  async chercherDestinataires(
    query: RechercheDestinatairesQueryDto,
    utilisateurId: string,
  ): Promise<PaginatedDestinatairesDto> {
    const fiche = await this.prisma.personnel.findUnique({
      where: { userId: utilisateurId },
      select: { actif: true },
    });
    if (!fiche?.actif) {
      throw new ForbiddenException('La recherche d’un destinataire est réservée au personnel');
    }

    const { page, limit } = query;
    const mots = sansAccents(query.q).split(/\s+/).filter(Boolean);
    // Prisma ne sait pas ignorer les accents : la base désigne les fiches, le
    // reste de la requête est inchangé. `strpos` prend « % » et « _ » au mot.
    const trouvees = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT f."id" FROM (
        SELECT p."id", lower(regexp_replace(
          normalize(concat_ws(' ', u."nom", u."prenom", p."poste", d."nom"), NFD),
          '[\\u0300-\\u036f]', '', 'g')) AS "texte"
        FROM "Personnel" p
        JOIN "Utilisateur" u ON u."id" = p."userId"
        LEFT JOIN "Departement" d ON d."id" = p."departementId"
        WHERE p."actif" AND u."estActif" AND p."userId" <> ${utilisateurId}
      ) f
      WHERE NOT EXISTS (SELECT 1 FROM unnest(${mots}::text[]) AS mot WHERE strpos(f."texte", mot) = 0)`;
    const where: Prisma.PersonnelWhereInput = { id: { in: trouvees.map((f) => f.id) } };
    const [fiches, total] = await Promise.all([
      this.prisma.personnel.findMany({
        where,
        select: {
          poste: true,
          departement: { select: { nom: true } },
          utilisateur: { select: { id: true, nom: true, prenom: true } },
        },
        orderBy: [{ utilisateur: { nom: 'asc' } }, { utilisateur: { prenom: 'asc' } }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.personnel.count({ where }),
    ]);
    return {
      data: fiches.map(({ poste, departement, utilisateur }) => ({
        ...utilisateur,
        poste,
        departement: departement?.nom ?? null,
      })),
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  findRecus(query: ListMessageQueryDto, utilisateurId: string): Promise<PaginatedMessageResponseDto> {
    return this.findPaginated(query, { destinataires: { some: { id: utilisateurId } } }, utilisateurId);
  }

  findEnvoyes(query: ListMessageQueryDto, utilisateurId: string): Promise<PaginatedMessageResponseDto> {
    return this.findPaginated(query, { expediteurId: utilisateurId }, utilisateurId);
  }

  private async findPaginated(
    query: ListMessageQueryDto,
    where: Prisma.MessageInterneWhereInput,
    utilisateurId: string,
  ): Promise<PaginatedMessageResponseDto> {
    const [rows, total] = await Promise.all([
      this.prisma.messageInterne.findMany({
        where,
        select: messageSelect(utilisateurId),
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
    return { data: rows.map((row) => this.toDto(row, utilisateurId)), meta };
  }

  async findOne(id: string, utilisateurId: string): Promise<MessageDetailResponseDto> {
    return this.toDetailDto(await this.chargerLisible(id, utilisateurId), utilisateurId);
  }

  private async chargerLisible(id: string, utilisateurId: string): Promise<MessageDetailRow> {
    const row = await this.prisma.messageInterne.findUnique({
      where: { id },
      select: MESSAGE_DETAIL_SELECT,
    });
    if (!row) {
      throw new NotFoundException(`Message introuvable (id: ${id})`);
    }

    const estExpediteur = row.expediteurId === utilisateurId;
    const estDestinataire = row.destinataires.some((d) => d.id === utilisateurId);
    if (!estExpediteur && !estDestinataire) {
      throw new ForbiddenException("Vous n'avez pas accès à ce message.");
    }

    return row;
  }

  /**
   * Fil du message, du plus récent au plus ancien. Limité aux messages que
   * l'appelant peut lire : être destinataire d'une réponse n'ouvre pas les
   * échanges précédents.
   */
  async findFil(id: string, query: ListMessageQueryDto, utilisateurId: string): Promise<PaginatedFilResponseDto> {
    const racineId = (await this.chargerLisible(id, utilisateurId)).filId ?? id;
    const where: Prisma.MessageInterneWhereInput = {
      AND: [{ OR: [{ id: racineId }, { filId: racineId }] }, lisiblesPar(utilisateurId)],
    };
    const { page, limit } = query;
    const [rows, total] = await Promise.all([
      this.prisma.messageInterne.findMany({
        where,
        select: MESSAGE_DETAIL_SELECT,
        orderBy: [{ date: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.messageInterne.count({ where }),
    ]);
    return {
      data: rows.map((row) => this.toDetailDto(row, utilisateurId)),
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  async compterNonLus(utilisateurId: string): Promise<CompteMessagesDto> {
    const count = await this.prisma.messageInterne.count({ where: nonLusPar(utilisateurId) });
    return { count };
  }

  /**
   * Date la première lecture des messages reçus parmi `messageIds`, et lit
   * leurs notifications. Rejouer l'appel, par exemple après une coupure
   * réseau, ne change ni la date ni l'audit.
   */
  async marquerLus(messageIds: string[], utilisateurId: string): Promise<CompteMessagesDto> {
    return this.prisma.$transaction(async (tx) => {
      const aLire = await tx.messageInterne.findMany({
        where: { id: { in: messageIds }, ...nonLusPar(utilisateurId) },
        select: { id: true },
      });
      if (aLire.length === 0) return { count: 0 };

      const lus = await tx.lectureMessage.createManyAndReturn({
        data: aLire.map(({ id }) => ({ messageId: id, utilisateurId })),
        skipDuplicates: true,
        select: { messageId: true },
      });
      const ids = lus.map((l) => l.messageId);
      await this.audit.recordMany(
        tx,
        ids.map((entityId) => ({
          action: 'UPDATE' as const,
          entity: 'MessageInterne' as const,
          entityId,
          actorId: utilisateurId,
          details: { operation: 'LECTURE' },
        })),
      );
      await this.notifications.marquerLuesPourObjets(tx, 'MessageInterne', ids, utilisateurId);
      return { count: ids.length };
    });
  }

  private toDetailDto(row: MessageDetailRow, utilisateurId: string): MessageDetailResponseDto {
    return {
      ...this.toDto(row, utilisateurId),
      // Un destinataire ne sait pas si les autres ont lu.
      lectures: row.expediteurId === utilisateurId ? row.lectures : [],
      pieces: row.pieces.map(({ fichier: { id: fichierId, ...fichier } }) => ({ fichierId, ...fichier })),
    };
  }

  private toDto(row: MessageRow, utilisateurId: string): MessageResponseDto {
    return {
      id: row.id,
      expediteurId: row.expediteurId,
      expediteurNom: row.expediteur.nom,
      expediteurPrenom: row.expediteur.prenom,
      destinataires: row.destinataires,
      contenu: row.contenu,
      nombrePieces: row._count.pieces,
      reponseAId: row.reponseAId,
      luLe: row.lectures.find((l) => l.utilisateurId === utilisateurId)?.luLe ?? null,
      nombreLectures: row.expediteurId === utilisateurId ? row._count.lectures : null,
      date: row.date,
      createdAt: row.createdAt,
    };
  }
}
