import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateMessageDto } from './dto/create-message.dto';
import { PaginatedDestinatairesDto, RechercheDestinatairesQueryDto } from './dto/destinataires.dto';
import { CompteMessagesDto, MarquerLusDto } from './dto/lecture-message.dto';
import { ListMessageQueryDto } from './dto/list-message-query.dto';
import {
  MessageDetailResponseDto,
  MessageResponseDto,
  PaginatedFilResponseDto,
  PaginatedMessageResponseDto,
} from './dto/message.response.dto';
import { MessageService } from './message.service';

@ApiTags('Messagerie interne')
@ApiBearerAuth('JWT')
@Controller({ path: 'messages', version: '1' })
export class MessageController {
  constructor(private readonly messageService: MessageService) {}

  @Post()
  @ApiOperation({ summary: 'Envoyer un message interne à un ou plusieurs destinataires' })
  @ApiBody({ type: CreateMessageDto })
  @ApiResponse({ status: 201, type: MessageResponseDto })
  @ApiResponse({ status: 400, description: 'Trop de destinataires ou de pièces, ou message trop long' })
  @ApiResponse({
    status: 404,
    description:
      'Destinataire introuvable ou inactif, pièce absente de vos dépôts ou déjà jointe, ' +
      'message auquel répondre introuvable parmi les vôtres',
  })
  @ApiResponse({ status: 429, description: 'Trop de destinataires atteints sur une heure' })
  create(
    @Body() dto: CreateMessageDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MessageResponseDto> {
    return this.messageService.create(dto, user.id);
  }

  @Get('recus')
  @ApiOperation({ summary: 'Lister les messages reçus' })
  @ApiResponse({ status: 200, type: PaginatedMessageResponseDto })
  findRecus(
    @Query() query: ListMessageQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedMessageResponseDto> {
    return this.messageService.findRecus(query, user.id);
  }

  @Get('envoyes')
  @ApiOperation({ summary: 'Lister les messages envoyés' })
  @ApiResponse({ status: 200, type: PaginatedMessageResponseDto })
  findEnvoyes(
    @Query() query: ListMessageQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedMessageResponseDto> {
    return this.messageService.findEnvoyes(query, user.id);
  }

  @Get('destinataires')
  @ApiOperation({ summary: 'Chercher un membre du personnel à qui écrire, par nom, poste ou département' })
  @ApiResponse({ status: 200, type: PaginatedDestinatairesDto })
  @ApiResponse({ status: 403, description: 'Compte sans fiche active du personnel' })
  chercherDestinataires(
    @Query() query: RechercheDestinatairesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedDestinatairesDto> {
    return this.messageService.chercherDestinataires(query, user.id);
  }

  @Get('non-lus/compte')
  @ApiOperation({ summary: 'Compter mes messages reçus et non lus' })
  @ApiResponse({ status: 200, type: CompteMessagesDto })
  compterNonLus(@CurrentUser() user: AuthenticatedUser): Promise<CompteMessagesDto> {
    return this.messageService.compterNonLus(user.id);
  }

  @Patch('lecture')
  @ApiOperation({
    summary: 'Marquer comme lus des messages reçus',
    description:
      'Renvoie le nombre de messages passés à l’état lu. Un message déjà lu, inconnu ou non ' +
      'reçu est ignoré : l’appel peut être rejoué. Les notifications de ces messages sont lues aussi.',
  })
  @ApiResponse({ status: 200, type: CompteMessagesDto })
  marquerLus(
    @Body() dto: MarquerLusDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CompteMessagesDto> {
    return this.messageService.marquerLus(dto.messageIds, user.id);
  }

  @Get(':id/fil')
  @ApiOperation({
    summary: 'Fil de discussion d’un message',
    description:
      'Du plus récent au plus ancien, le message demandé compris. Seuls les messages que ' +
      'l’appelant a envoyés ou reçus y figurent.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PaginatedFilResponseDto })
  @ApiResponse({ status: 403, description: 'Ni expéditeur ni destinataire de ce message' })
  @ApiResponse({ status: 404, description: 'Message introuvable' })
  findFil(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListMessageQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedFilResponseDto> {
    return this.messageService.findFil(id, query, user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Détail d’un message' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MessageDetailResponseDto })
  @ApiResponse({ status: 403, description: 'Ni expéditeur ni destinataire de ce message' })
  @ApiResponse({ status: 404, description: 'Message introuvable' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MessageDetailResponseDto> {
    return this.messageService.findOne(id, user.id);
  }
}
